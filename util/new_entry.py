import os
import re
import json
import subprocess
import sys
import requests
import logging
from pathlib import Path
from PIL import Image
from datetime import date
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from bs4 import BeautifulSoup

from touch import stamp

logging.basicConfig(level=logging.INFO,format='%(asctime)s %(levelname)s %(message)s')
API_URL="https://chatgpt.tobiasmue91.workers.dev/"
# Every entry has exactly one category; their ids, names and what belongs in them are in data/categories.json.
CATEGORIES=json.loads((Path(__file__).resolve().parent.parent/"data"/"categories.json").read_text(encoding="utf-8"))
# Tags are not shown anywhere: they are words the search knows an entry by, and what links to old filters (?kind=puzzle, ?tag=retro) go by.
G_TAGS=["arcade","puzzle","card","board","strategy","simulation","word","trivia","singleplayer","multiplayer","relaxing","competitive","educational","retro","logic","fast-paced"]
T_TAGS=["converter","generator","calculator","image","audio","video","text","utility","productivity","creative","developer","educational","privacy","social","entertainment","data"]

def get_base_dir():
    return Path(__file__).resolve().parent.parent

def get_latest_git_added_file(directory, base_dir):
    try:
        os.chdir(base_dir)
        result = subprocess.run(
            ["git", "log", "--diff-filter=A", "--name-only", "--pretty=format:", directory],
            capture_output=True, text=True, check=True
        )
        files = [line.strip() for line in result.stdout.split('\n') if line.strip()]
        return files[0] if files else None
    except subprocess.CalledProcessError:
        print("Error executing git command. Make sure git is installed and this is a git repository.")
        return None

def get_latest_git_added_file_any(base_dir):
    latest_files = {}

    for directory in ["tools", "games"]:
        entry_type = "tool" if directory == "tools" else "game"
        json_file = base_dir / "data" / f"{entry_type}s.json"
        existing_ids = set()
        if json_file.exists():
            with open(json_file, 'r', encoding='utf-8') as f:
                existing_ids = {e.get('id') for e in json.load(f)}

        dir_path = base_dir / directory
        if not dir_path.exists():
            continue

        for html_file in dir_path.glob("*.html"):
            if html_file.stem not in existing_ids:
                # Use file modification time to determine the newest unregistered file
                mtime = html_file.stat().st_mtime
                # as_posix(), not str(): on Windows str() yields "games\\x.html",
                # which then lands verbatim in the JSON url and the sidebar href.
                rel = html_file.relative_to(base_dir).as_posix()
                latest_files[rel] = (mtime, entry_type)

    if not latest_files:
        return None, None

    latest_file = max(latest_files.items(), key=lambda x: x[1][0])
    return latest_file[0], latest_file[1][1]

def parse_html_file(file_path):
    title = None
    description = None
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            soup = BeautifulSoup(f.read(), 'html.parser')
            title_tag = soup.find('title')
            if title_tag and title_tag.string:
                title = clean_title(title_tag.string.strip())
            meta_desc = soup.find('meta', attrs={'name': 'description'})
            if meta_desc and meta_desc.get('content'):
                description = meta_desc['content'].strip()
    except Exception as e:
        print(f"Error parsing HTML: {e}")
    return title, description

def clean_title(title):
    """Strip the site-name suffix some pages carry in their <title>.

    Four sidebar entries read "... | GPTGames" because the raw tag was used
    as the link text.
    """
    if not title:
        return title
    for sep in (" | ", " — ", " - "):
        if title.endswith(sep + "GPTGames"):
            return title[: -len(sep + "GPTGames")].strip()
    return title.strip()

def normalise_rel_path(file_path):
    """Catalogue urls are always forward-slashed, whatever the OS."""
    return str(file_path).replace("\\", "/").lstrip("/")

def get_next_screenshot_number(screenshots_dir):
    existing_screenshots = list(screenshots_dir.glob("screenshot_*.webp")) + list(screenshots_dir.glob("screenshot_*.png"))
    if not existing_screenshots:
        return 0
    numbers = []
    for screenshot in existing_screenshots:
        try:
            number = int(screenshot.stem.split('_')[1])
            numbers.append(number)
        except (IndexError, ValueError):
            continue
    return max(numbers) + 1 if numbers else 0

def update_json_file(json_file_path, new_entry):
    if not os.path.exists(json_file_path):
        json_file_path.parent.mkdir(parents=True, exist_ok=True)
        with open(json_file_path, 'w', encoding='utf-8') as f:
            json.dump([], f)
    with open(json_file_path, 'r', encoding='utf-8') as f:
        entries = json.load(f)
    for i, entry in enumerate(entries):
        if entry.get('id') == new_entry['id']:
            entries[i] = new_entry
            break
    else:
        entries.append(new_entry)
    with open(json_file_path, 'w', encoding='utf-8') as f:
        # ensure_ascii=False: the default rewrites every em-dash in the file as
        # \uXXXX, turning one new entry into a diff across the whole catalogue.
        json.dump(entries, f, indent=2, ensure_ascii=False)
        f.write('\n')

def update_sidebar(base_dir, file_path, entry_name):
    sidebar_path = base_dir / "sidebar.html"
    try:
        with open(sidebar_path, 'r', encoding='utf-8') as f:
            sidebar_content = f.readlines()
        end_line_index = None
        for i, line in enumerate(sidebar_content):
            if '<!-- end -->' in line:
                end_line_index = i
                break
        if end_line_index is not None:
            new_item = f'      <li><a href="/{file_path}">{entry_name}</a></li>\n'
            sidebar_content.insert(end_line_index, new_item)
            with open(sidebar_path, 'w', encoding='utf-8') as f:
                f.writelines(sidebar_content)
            print(f"Added entry to sidebar.html")
            return True
        else:
            print("Couldn't find '<!-- end -->' comment in sidebar.html")
            return False
    except Exception as e:
        print(f"Error updating sidebar: {e}")
        return False

SITE_BASE = "https://www.gptgames.dev/"

def update_sitemap(base_dir, file_path, entry_date):
    """Add the page to sitemap.xml, alphabetically, if it is not there yet.

    CLAUDE.md lists sitemap.xml as one of the five edits a new entry needs,
    and this script never made it — which is why ten pages were in the JSON
    but absent from the sitemap.
    """
    sitemap_path = base_dir / "sitemap.xml"
    try:
        with open(sitemap_path, 'r', encoding='utf-8') as f:
            sitemap = f.read()
    except FileNotFoundError:
        print("sitemap.xml not found, skipping")
        return False

    loc = SITE_BASE + normalise_rel_path(file_path)
    if f"<loc>{loc}</loc>" in sitemap:
        print(f"Already in sitemap.xml: {loc}")
        return True

    block = (f"  <url>\n"
             f"    <loc>{loc}</loc>\n"
             f"    <lastmod>{entry_date}</lastmod>\n"
             f"    <priority>0.80</priority>\n"
             f"  </url>\n")

    blocks = re.findall(r"  <url>\n.*?\n  </url>\n", sitemap, re.S)
    for existing in blocks:
        m = re.search(r"<loc>(.*?)</loc>", existing)
        if m and m.group(1) != SITE_BASE and m.group(1) > loc:
            sitemap = sitemap.replace(existing, block + existing, 1)
            break
    else:
        sitemap = sitemap.replace("</urlset>", block + "</urlset>")

    with open(sitemap_path, 'w', encoding='utf-8') as f:
        f.write(sitemap)
    print(f"Added entry to sitemap.xml")
    return True

def git_add_file(file_path):
    try:
        subprocess.run(["git", "add", str(file_path)], check=True)
        print(f"Added {file_path} to git")
        return True
    except subprocess.CalledProcessError as e:
        print(f"Error adding file to git: {e}")
        return False

def take_screenshot(driver, url, screenshot_file):
    driver.get(url)
    hide_elements_script = """
    document.querySelectorAll('a.logo').forEach(el => {
        el.style.display = 'none';
    });
    const sidebarToggle = document.getElementById('sidebar-toggle');
    if (sidebarToggle) {
        sidebarToggle.style.display = 'none';
    }
    """
    driver.execute_script(hide_elements_script)
    driver.implicitly_wait(1)
    driver.save_screenshot(str(screenshot_file))

def classify_entry(title, description, entry_type):
    """Use LLM to assign the category and tags to the entry."""
    cats = CATEGORIES[f"{entry_type}s"]
    ids = [c["id"] for c in cats]
    listed = "\n".join(f'- {c["id"]}: {c["what"]}' for c in cats)
    tags = G_TAGS if entry_type == "game" else T_TAGS
    prompt = f"""Classify this {entry_type}:
Title: {title}
Description: {description[:200] if description else 'N/A'}

Assign:
1. The one category it belongs in, by what the visitor does there:
{listed}
2. 1-3 tags from: {', '.join(tags)}

Respond ONLY with valid JSON, no markdown:
{{"category":"category-id","tags":["tag1","tag2"]}}"""

    try:
        resp = requests.post(API_URL,
            headers={"Content-Type":"application/json","Accept":"*/*"},
            json={"model":"gpt-4o-mini","temperature":0.3,"max_tokens":256,
                  "messages":[{"role":"system","content":prompt}]},
            timeout=30)
        resp.raise_for_status()
        text = resp.json()["choices"][0]["message"]["content"].strip()
        if text.startswith("```"):
            text = text.split("\n",1)[1] if "\n" in text else text[3:]
            if text.endswith("```"): text = text[:-3]
            text = text.strip()
        result = json.loads(text)
        # Validate against allowed values
        result["tags"] = [t for t in result.get("tags",[]) if t in tags][:3]
        # Without a category that exists it is asked for by hand: there is no "other" to fall back on.
        return result if result.get("category") in ids else None
    except Exception as e:
        logging.warning(f"LLM classification failed: {e}")
        return None

if __name__ == "__main__":
    base_dir = get_base_dir()
    latest_file, entry_type = get_latest_git_added_file_any(base_dir)

    if latest_file:
        file_path = latest_file
        full_path = base_dir / file_path
        print(f"Found recently added file: {file_path}")
        print(f"Detected type: {entry_type}")
    else:
        print("No recently added file found in tools or games directories.")
        entry_type = ""
        while entry_type not in ["tool", "game"]:
            entry_type = input("Are you adding a tool or a game? (tool/game): ").lower()
            if entry_type not in ["tool", "game"]:
                print("Please enter either 'tool' or 'game'.")
        file_path = normalise_rel_path(input(f"Enter the {entry_type} file path: "))
        full_path = base_dir / file_path

    title, description = parse_html_file(full_path)
    if not title:
        title = Path(file_path).stem.replace("_", " ").title()
    if not description:
        description = ""

    print(f"\nTitle: {title}")
    print(f"Description: {description}")
    confirm = input("Are these correct? (yes/no): ").lower()
    if confirm != "yes":
        new_title = input(f"Enter title [{title}]: ").strip()
        if new_title:
            title = new_title
        new_description = input(f"Enter description [{description}]: ").strip()
        if new_description:
            description = new_description

    ai_powered = input("Is this AI powered? (yes/no): ").lower() == "yes"
    featured = input("Should this be featured? Roughly one a month earns it, default no (yes/no): ").lower() == "yes"

    two_players = entry_type == "game" and input("Can two or more people play it together? (yes/no): ").lower() == "yes"

    cats_list = [c["id"] for c in CATEGORIES[f"{entry_type}s"]]
    tags_list = G_TAGS if entry_type == "game" else T_TAGS

    def ask_category(default=""):
        print("  Available categories:")
        for c in CATEGORIES[f"{entry_type}s"]:
            print(f'    {c["id"]}: {c["what"]}')
        while True:
            answer = input(f"  Enter category{f' [{default}]' if default else ''}: ").strip() or default
            if answer in cats_list:
                return answer

    # LLM classification
    print("\nClassifying entry with LLM...")
    classification = classify_entry(title, description, entry_type)
    if classification:
        category = classification["category"]
        tags = classification["tags"]
        print(f"  Category: {category}")
        print(f"  Tags: {tags}")
        confirm_cls = input("Accept classification? (yes/no): ").lower()
        if confirm_cls != "yes":
            category = ask_category(category)
            print(f"  Available tags: {', '.join(tags_list)}")
            tags_input = input(f"  Enter tags comma-separated [{', '.join(tags)}]: ").strip()
            if tags_input:
                tags = [t.strip() for t in tags_input.split(",") if t.strip() in tags_list][:3]
    else:
        print("  LLM classification failed, entering manually.")
        category = ask_category()
        print(f"  Available tags: {', '.join(tags_list)}")
        tags_input = input("  Enter tags comma-separated: ").strip()
        tags = [t.strip() for t in tags_input.split(",") if t.strip() in tags_list][:3] if tags_input else []

    screenshots_dir = base_dir / "screenshots"
    screenshots_dir.mkdir(exist_ok=True)
    screenshot_number = get_next_screenshot_number(screenshots_dir)
    screenshot_file = screenshots_dir / f"screenshot_{screenshot_number}.webp"

    chrome_options = Options()
    chrome_options.add_argument("--headless")
    driver = webdriver.Chrome(options=chrome_options)
    driver.set_window_size(800, 800)
    take_screenshot(driver, f"http://localhost:80/{file_path}", screenshot_file)
    driver.quit()

    image = Image.open(screenshot_file)
    resized_image = image.resize((260, 260), Image.LANCZOS)
    resized_image.save(screenshot_file, format="WEBP", quality=90, lossless=True)
    git_add_file(screenshot_file)

    entry_id = Path(file_path).stem
    today = date.today().strftime("%Y-%m-%d")
    now = stamp()
    json_entry = {
        "id": entry_id,
        "title": title,
        "description": description,
        "url": file_path,
        "screenshot": f"screenshots/screenshot_{screenshot_number}.webp",
        "type": entry_type,
        "category": category,
        **({"multiplayer": True} if two_players else {}),
        "aiPowered": ai_powered,
        "featured": featured,
        "date": today,
        "updated": now,
        "tags": tags
    }

    json_file = base_dir / "data" / f"{entry_type}s.json"
    update_json_file(json_file, json_entry)
    git_add_file(json_file)
    update_sidebar(base_dir, file_path, title)
    git_add_file(base_dir / "sidebar.html")
    update_sitemap(base_dir, file_path, now)
    git_add_file(base_dir / "sitemap.xml")
    # The static lists in games/index.html and tools/index.html are a crawler's way to the new page.
    subprocess.run([sys.executable, str(base_dir / "util" / "hub_pages.py")], check=True)
    git_add_file(base_dir / f"{entry_type}s" / "index.html")

    print(f"\nAdded new {entry_type} entry to {json_file}:")
    print(json.dumps(json_entry, indent=2))
    print("\nAll files have been added to git.")
    print("Still to do: node util/related.mjs, then a line in util/app_icons/icons.txt and node util/app_icons/build.mjs, then node util/saves.mjs <id> (CLAUDE.md, adding a game or tool)")
    print("Don't forget to commit the changes!")