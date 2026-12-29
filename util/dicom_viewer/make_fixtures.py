"""Makes test/dicom_viewer.fixtures.json: pictures packed by other people's encoders, and files as pydicom writes them.

    pip install pydicom imagecodecs pillow numpy        (and opj_compress: apt install libopenjp2-tools)
    python util/dicom_viewer/make_fixtures.py            writes the fixtures
    python util/dicom_viewer/make_fixtures.py --many 9   about 500 random pictures into a folder of its own (seed 9), for a change in a decoder:
                                                         DICOM_MANY=<folder> npm run test:dicom compares all of them

The judges: CharLS (JPEG-LS), libjpeg-turbo (JPEG, lossless and not), OpenJPEG (JPEG 2000), and for lossless pictures the picture itself.
"""
import base64, io, json, os, subprocess, sys, tempfile, warnings, zlib
import imagecodecs as ic
import numpy as np
import pydicom
from PIL import Image
from pydicom import uid
from pydicom.dataset import Dataset, FileDataset, FileMetaDataset
from pydicom.encaps import encapsulate, encapsulate_extended

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "test", "dicom_viewer.fixtures.json")
b64 = lambda b: base64.b64encode(b).decode()
packed = lambda b: b64(zlib.compress(b, 9)[2:-4])  # raw deflate


def picture(r, w, h, bits, n=1, kind=None):
    y, x = np.mgrid[0:h, 0:w]
    k, planes = kind or r.choice(["smooth", "noise", "flat", "mix", "steps"]), []
    for c in range(n):
        s = .5 + .25 * np.sin(x / (7 + c * 3) + c) + .24 * np.cos(y / (9 + c) + x / 31)
        if k == "noise": s = r.random((h, w))
        if k == "flat": s = np.where((x // 17 + y // 13) % 2, .2, .7)
        if k == "mix": s = np.where(x < w // 2, s, np.where(y < h // 2, 0, r.random((h, w))))
        if k == "steps": s = np.floor(s * 12) / 12
        if k in ("smooth", "mix"): s = np.clip(s + r.normal(0, .004, (h, w)), 0, 1)
        planes.append(np.round(s * ((1 << bits) - 1)).astype(np.uint16 if bits > 8 else np.uint8))
    return planes[0] if n == 1 else np.stack(planes, -1)


def pictures(seed, counts, most):
    """-> [kind, data, expected samples, allowed difference, what it is]"""
    r, out = np.random.default_rng(seed), []
    size = lambda least=2: (int(r.integers(least, most)), int(r.integers(least, most)))
    jls, lossless, dct, other, pil2k, opj = counts
    for t in range(jls):
        (w, h), bits, n = size(), int(r.choice([2, 4, 6, 8, 10, 12, 14, 16])), int(r.choice([1, 1, 3]))
        near = int(r.choice([0, 0, 0, 1, 3, 7])) if bits >= 6 else 0
        if n == 3: bits = 8 if r.random() < .6 else 16
        d = ic.jpegls_encode(picture(r, w, h, bits, n), level=near, bitspersample=bits)
        out.append(["jls", d, ic.jpegls_decode(d), 0, f"{w}x{h}x{n}, {bits} bit, near {near}"])
    for t in range(lossless):
        (w, h), bits, n = size(), int(r.choice([8, 9, 10, 12, 14, 16])), int(r.choice([1, 1, 3]))
        a, rgb = picture(r, w, h, bits, n), "RGB" if n == 3 else None
        out.append(["jpeg", ic.jpeg8_encode(a, lossless=True, predictor=t % 7 + 1, bitspersample=bits, colorspace=rgb, outcolorspace=rgb), a, 0, f"lossless {w}x{h}x{n}, {bits} bit, predictor {t % 7 + 1}"])
    for t in range(dct):
        (w, h), bits = size(), 12 if t % 2 else 8
        d = ic.jpeg8_encode(picture(r, w, h, bits, 1, "smooth"), level=int(r.integers(40, 98)), bitspersample=bits)
        out.append(["jpeg", d, ic.jpeg8_decode(d), 2, f"{w}x{h}, {bits} bit"])
    for t in range(other):
        (w, h), n, f = size(), 3 if t % 2 else 1, io.BytesIO()
        kw = {"restart_marker_blocks": int(r.integers(1, 9))} if t % 5 == 0 else {}
        Image.fromarray(picture(r, w, h, 8, n, "smooth")).save(f, "JPEG", quality=int(r.integers(40, 97)), progressive=t % 4 > 1, subsampling=0, **kw)
        out.append(["jpeg", f.getvalue(), np.array(Image.open(f)), 4 if n == 3 else 2, f"{w}x{h}x{n}, progressive {t % 4 > 1} {kw}"])
    tmp = os.path.join(tempfile.mkdtemp(), "x")
    while pil2k > 0:
        pil2k -= 1
        (w, h), (mode, bits, n) = size(3), [("L", 8, 1), ("I;16", 16, 1), ("RGB", 8, 3)][int(r.integers(3))]
        im, irr = Image.fromarray(picture(r, w, h, bits, n)), bool(r.random() < .45)
        kw = dict(irreversible=irr, num_resolutions=int(r.integers(1, 7)), progression=str(r.choice(["LRCP", "RLCP", "RPCL", "PCRL", "CPRL"])), no_jp2=bool(r.random() < .7))
        if r.random() < .5: kw["codeblock_size"] = (int(2 ** r.integers(2, 7)), int(2 ** r.integers(2, 7)))
        if r.random() < .4: kw["tile_size"] = (int(r.integers(20, 90)), int(r.integers(20, 90)))
        if r.random() < .4: kw["precinct_size"] = (int(2 ** r.integers(4, 8)), int(2 ** r.integers(4, 8)))
        if r.random() < .5: kw.update(quality_mode="rates", quality_layers=[int(q) for q in sorted(r.integers(2, 30, int(r.integers(1, 5))))[::-1]])
        if n == 3: kw["mct"] = int(r.integers(0, 2))
        if r.random() < .2: kw["offset"] = (int(r.integers(0, 20)), int(r.integers(0, 20)))
        if "offset" in kw and "tile_size" in kw: kw["tile_offset"] = (0, 0)
        pid = os.fork()  # some settings make the encoder abort the whole process
        if not pid:
            os.dup2(os.open(os.devnull, os.O_WRONLY), 2)
            try: im.save(tmp + ".j2k", "JPEG2000", **kw); os._exit(0)
            except BaseException: os._exit(1)
        if os.waitpid(pid, 0)[1]: continue
        try: d = open(tmp + ".j2k", "rb").read(); ref = ic.jpeg2k_decode(d)
        except Exception: continue
        # against OpenJPEG and not the picture: Pillow writes the tiles at the right edge wrong
        out.append(["j2k", d, ref, 4 if bits == 16 and (irr or "quality_layers" in kw) else 1 if irr or "quality_layers" in kw or "tile_size" in kw else 0, f"{w}x{h}x{n}, {bits} bit, {kw}"])
    for t in range(opj):
        (w, h), bits, irr, style = size(6), int(r.choice([8, 12, 16])), t % 3 == 0, int(r.integers(0, 64))
        a = picture(r, w, h, bits)
        with open(tmp + ".pgm", "wb") as f: f.write(b"P5\n%d %d\n%d\n" % (w, h, (1 << bits) - 1) + (a.astype(">u2") if bits > 8 else a).tobytes())
        cmd = ["opj_compress", "-i", tmp + ".pgm", "-o", tmp + ".j2k", "-M", str(style), "-n", str(int(r.integers(1, 6)))] + ["-I"] * irr + ["-SOP", "-EPH"] * (t % 4 == 0) + ["-r", "20,8,2"] * (t % 5 == 0)
        if t % 7 == 0 and bits < 16 and not style & 1: cmd += ["-ROI", f"c=0,U={bits + 4}"]
        if t % 6 == 1: cmd += ["-t", f"{int(r.integers(12, 60))},{int(r.integers(12, 60))}"]
        if subprocess.run(cmd, capture_output=True).returncode: continue
        d, lossy = open(tmp + ".j2k", "rb").read(), irr or t % 5 == 0
        if not lossy and (ic.jpeg2k_decode(d) != a).any(): continue  # OpenJPEG writes a tile one pixel wide wrong and cannot read it back either
        out.append(["j2k", d, ic.jpeg2k_decode(d) if lossy else a, (4 if bits == 16 else 1) if lossy else 0, f"opj_compress {w}x{h}, {bits} bit, " + " ".join(cmd[5:])])
    return out


def files():
    """Files as hospitals write them -> {name: [bytes, expected values of the last frame]}"""
    out, r = {}, np.random.default_rng(3)
    y, x = np.mgrid[0:26, 0:34]
    ct = (np.where((x - 17) ** 2 + (y - 13) ** 2 < 120, 40 + 20 * np.sin(x / 5), -1000) + r.normal(0, 6, x.shape)).astype("i2")
    u = (ct + 1024).astype("u2") & 0xFFF
    film = np.stack([np.roll(u, k * 3, 1) for k in range(5)])
    item = lambda **k: (lambda q: [setattr(q, a, b) for a, b in k.items()] and q)(Dataset())
    explicit = uid.ExplicitVRLittleEndian

    def base(a, ts=explicit, bits=None, signed=None, **kw):
        m = FileMetaDataset()
        m.TransferSyntaxUID, m.MediaStorageSOPClassUID, m.MediaStorageSOPInstanceUID = ts, "1.2.840.10008.5.1.4.1.1.2", f"1.2.3.{len(out) + 1}"
        d = FileDataset(None, {}, file_meta=m, preamble=b"\0" * 128)
        d.SOPClassUID, d.SOPInstanceUID, d.Modality, d.StudyInstanceUID, d.SeriesInstanceUID, d.SpecificCharacterSet, d.PatientName = m.MediaStorageSOPClassUID, m.MediaStorageSOPInstanceUID, "CT", "1.2.9", f"1.2.9.{len(out) + 1}", "ISO_IR 100", "Müller^Jörg"
        rgb = a.shape[-1] == 3
        d.Rows, d.Columns = a.shape[-3:-1] if rgb else a.shape[-2:]
        d.SamplesPerPixel, d.PhotometricInterpretation = (3, "RGB") if rgb else (1, "MONOCHROME2")
        if rgb: d.PlanarConfiguration = 0
        d.BitsAllocated = a.dtype.itemsize * 8
        d.BitsStored = bits or d.BitsAllocated
        d.HighBit, d.PixelRepresentation = d.BitsStored - 1, int(a.dtype.kind == "i" if signed is None else signed)
        for k, v in kw.items(): setattr(d, k, v)
        return d

    def add(name, d, want):
        f = io.BytesIO()
        d.save_as(f, enforce_file_format=True)
        out[name] = [f.getvalue(), want]

    d = base(ct, ImageOrientationPatient=[1, 0, 0, 0, 1, 0], ImagePositionPatient=[0, 0, 5], PixelSpacing=[.5, .25], WindowCenter=[40, 400], WindowWidth=[80, 2000]); d.PixelData = ct.tobytes(); add("signed", d, ct)
    for name, ts, enc in (("jls", uid.JPEGLSLossless, lambda a: ic.jpegls_encode(a, bitspersample=12)), ("jpeg", uid.JPEGLosslessSV1, lambda a: ic.jpeg8_encode(a, lossless=True, predictor=1, bitspersample=12)), ("j2k", uid.JPEG2000Lossless, lambda a: ic.jpeg2k_encode(a, codecformat="J2K", bitspersample=12))):
        d = base(u, ts, 12, 0); d.PixelData = encapsulate([enc(u)]); add(name, d, u)
        d = base(u, ts, 12, 1); d.PixelData = encapsulate([enc((ct & 0xFFF).astype("u2"))]); add(name + ", signed in 12 bits", d, ct)
    for n, a, b in (("rle, 16 bit", u, 12), ("rle, colour", np.stack([x * 7, y * 9, x + y], -1).astype("u1"), 8)):
        d = base(a, bits=b); d.PixelData = a.tobytes(); d.compress(uid.RLELossless); add(n, d, a)
    frames = [ic.jpegls_encode(f, bitspersample=12) for f in film]
    for name, kw in (("film with a table", dict(has_bot=True)), ("film in pieces", dict(has_bot=True, fragments_per_frame=3)), ("film in pieces without a table", dict(has_bot=False, fragments_per_frame=3))):
        d = base(film, uid.JPEGLSLossless, 12, NumberOfFrames=5, FrameTime="40"); d.PixelData = encapsulate(frames, **kw); add(name, d, film[-1])
    d = base(film, uid.JPEGLSLossless, 12, NumberOfFrames=5); d.PixelData, d.ExtendedOffsetTable, d.ExtendedOffsetTableLengths = encapsulate_extended(frames); add("film with a long table", d, film[-1])
    d = base(u, uid.JPEGLSLossless, 12); d.PixelData = encapsulate(frames[:1], fragments_per_frame=4); add("one picture in pieces", d, u)
    d = base(film, bits=12, NumberOfFrames=5); d.PixelData = film.tobytes()
    d.SharedFunctionalGroupsSequence = [item(PlaneOrientationSequence=[item(ImageOrientationPatient=[1, 0, 0, 0, 0, -1])], PixelMeasuresSequence=[item(PixelSpacing=[.5, .4], SliceThickness=3)], PixelValueTransformationSequence=[item(RescaleSlope=2, RescaleIntercept=-1024, RescaleType="HU")])]
    d.PerFrameFunctionalGroupsSequence = [item(PlanePositionSequence=[item(ImagePositionPatient=[0, k * 3., 0])], FrameVOILUTSequence=[item(WindowCenter=40 + k, WindowWidth=300)]) for k in range(5)]
    add("enhanced", d, film[-1])
    d = base(u, uid.ImplicitVRLittleEndian, 12); d.PixelData = u.tobytes(); d.private_block(0x29, "SIEMENS CSA HEADER", create=True).add_new(0x10, "OB", bytes(300000)); d.ReferencedImageSequence = [item(ReferencedSOPInstanceUID="1.2")]; add("implicit, 300 KB before the picture", d, u)
    q = u.copy(); q[:, :8] = 0
    d = base(q, bits=12, PixelPaddingValue=0); d.PhotometricInterpretation = "MONOCHROME1"; d.PixelData = q.tobytes(); add("padding, white is low", d, q)
    d = base(u, bits=12); d.SpecificCharacterSet = ["", "ISO 2022 IR 87"]; d.PatientName = "Yamada^Tarou=山田^太郎"; d.PixelData = u.tobytes(); add("japanese", d, u)
    d = base(u, bits=12); d.SpecificCharacterSet = "ISO_IR 144"; d.PatientName = "Иванов^Иван"; d.PixelData = u.tobytes(); add("russian", d, u)
    d = base(u, uid.DeflatedExplicitVRLittleEndian, 12); d.PixelData = u.tobytes(); add("deflated", d, u)
    d = base(u, bits=12); d.PixelData = (u << 4).tobytes(); d.HighBit = 15; add("high bit 15", d, u)
    rgb = np.stack([x * 7, y * 9, x + y], -1).astype("u1")
    d = base(rgb, PlanarConfiguration=1); d.PixelData = np.moveaxis(rgb, -1, 0).tobytes(); add("colour, one plane after the other", d, rgb)
    pal = (x // 3).astype("u1")
    d = base(pal); d.PhotometricInterpretation = "PALETTE COLOR"
    for k, c in enumerate(("Red", "Green", "Blue")):
        setattr(d, c + "PaletteColorLookupTableDescriptor", [256, 0, 16]); setattr(d, c + "PaletteColorLookupTableData", (np.arange(256) * (k + 1) % 256 * 257).astype("u2").tobytes())
    d.PixelData = pal.tobytes(); add("palette", d, np.stack([pal.astype(int) * (k + 1) % 256 for k in range(3)], -1))
    big = (u.astype("u4") * 70000); d = base(big); d.PixelData = big.tobytes(); add("32 bit", d, big)
    bits = (u > 900).astype("u1"); d = base(bits); d.BitsAllocated = d.BitsStored = 1; d.HighBit = 0; d.PixelData = np.packbits(bits.ravel(), bitorder="little").tobytes(); add("one bit", d, bits)
    return out


if __name__ == "__main__":
    if "--many" in sys.argv:
        seed = int(sys.argv[sys.argv.index("--many") + 1])
        folder = os.path.join(tempfile.gettempdir(), f"dicom_many_{seed}")
        os.makedirs(folder, exist_ok=True)
        some, name = pictures(seed, (120, 90, 30, 40, 170, 80), 140), os.path.join(folder, "pictures.json")
    else:
        some, name = pictures(4, (12, 9, 4, 8, 14, 12), 40), OUT
    data = {"pictures": [dict(kind=k, note=n, h=a.shape[0], w=a.shape[1], n=1 if a.ndim == 2 else a.shape[2], within=t, data=b64(d), want=packed(np.ascontiguousarray(a).astype("<u2").tobytes())) for k, d, a, t, n in some]}
    if name == OUT:
        data["files"] = [dict(name=k, file=packed(b), w=a.shape[1], h=a.shape[0], n=1 if a.ndim == 2 else 3, want=packed(np.ascontiguousarray(a).astype("<i8").tobytes())) for k, (b, a) in files().items()]
    with open(name, "w") as f: json.dump(data, f, indent=0, ensure_ascii=False); f.write("\n")
    print(len(some), "pictures ->", name, os.path.getsize(name) // 1024, "KB")
