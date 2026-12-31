import fs from 'fs';import vm from 'vm';
export function load(src){const c={Math,console};vm.createContext(c);vm.runInContext(src+';this.X={Game,KIND,yawTo,wrap,hyp,WEAPONS,GEAR,NODES,ARTS,BUILDS,HILL,WHO,AREAS,areaAt,buildMap,height,SPEED}',c);return c.X}
export const X=load(fs.readFileSync(new URL('core_all.js',import.meta.url),'utf8'));
