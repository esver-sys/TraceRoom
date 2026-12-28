import type { CatalogItemDef } from '../types.js'
import { bedDouble } from './bedroom/bed-double.js'
import { bedSingle } from './bedroom/bed-single.js'
import { dresser } from './bedroom/dresser.js'
import { dressingTable } from './bedroom/dressing-table.js'
import { mirrorFloor } from './bedroom/mirror-floor.js'
import { nightstand } from './bedroom/nightstand.js'
import { wardrobe } from './bedroom/wardrobe.js'
import { acWall } from './decor/ac-wall.js'
import { catTree } from './decor/cat-tree.js'
import { coffeeMachine } from './decor/coffee-machine.js'
import { floorLamp } from './decor/floor-lamp.js'
import { lampTable } from './decor/lamp-table.js'
import { monitorSetup } from './decor/monitor-setup.js'
import { plantDesk } from './decor/plant-desk.js'
import { plantPot } from './decor/plant-pot.js'
import { wallArt } from './decor/wall-art.js'
import { barCounter } from './dining/bar-counter.js'
import { barStool } from './dining/bar-stool.js'
import { diningChair } from './dining/dining-chair.js'
import { diningTableRound } from './dining/dining-table-round.js'
import { diningTable } from './dining/dining-table.js'
import { sideboard } from './dining/sideboard.js'
import { bathtub } from './kitchen-bath/bathtub.js'
import { fridge } from './kitchen-bath/fridge.js'
import { kitchenBase } from './kitchen-bath/kitchen-base.js'
import { kitchenIsland } from './kitchen-bath/kitchen-island.js'
import { kitchenUpper } from './kitchen-bath/kitchen-upper.js'
import { showerEnclosure } from './kitchen-bath/shower-enclosure.js'
import { toilet } from './kitchen-bath/toilet.js'
import { vanity } from './kitchen-bath/vanity.js'
import { washer } from './kitchen-bath/washer.js'
import { armchair } from './living/armchair.js'
import { coffeeTableRound } from './living/coffee-table-round.js'
import { coffeeTable } from './living/coffee-table.js'
import { ottoman } from './living/ottoman.js'
import { rug } from './living/rug.js'
import { shoeCabinet } from './living/shoe-cabinet.js'
import { sideTable } from './living/side-table.js'
import { sofa3seat } from './living/sofa-3seat.js'
import { sofaL } from './living/sofa-l.js'
import { tvStand } from './living/tv-stand.js'
import { tvWall } from './living/tv-wall.js'
import { doorArch } from './openings/door-arch.js'
import { doorDouble } from './openings/door-double.js'
import { doorSingle } from './openings/door-single.js'
import { doorSliding } from './openings/door-sliding.js'
import { windowBay } from './openings/window-bay.js'
import { windowFloor } from './openings/window-floor.js'
import { windowStandard } from './openings/window-standard.js'
import { pipeShaft } from './structure/pipe-shaft.js'
import { structuralPillar } from './structure/structural-pillar.js'
import { bookcaseLow } from './study/bookcase-low.js'
import { bookshelf } from './study/bookshelf.js'
import { deskL } from './study/desk-l.js'
import { desk } from './study/desk.js'
import { officeChair } from './study/office-chair.js'

// The sidebar and catalog queries use this order.
export const CATALOG_ITEMS: readonly CatalogItemDef[] = [
  // openings
  doorSingle,
  doorSliding,
  doorDouble,
  doorArch,
  windowStandard,
  windowFloor,
  windowBay,
  // structure
  structuralPillar,
  pipeShaft,
  // living
  sofa3seat,
  sofaL,
  armchair,
  coffeeTable,
  coffeeTableRound,
  sideTable,
  tvStand,
  tvWall,
  shoeCabinet,
  ottoman,
  rug,
  // dining
  diningTable,
  diningTableRound,
  diningChair,
  sideboard,
  barCounter,
  barStool,
  // bedroom
  bedDouble,
  bedSingle,
  nightstand,
  wardrobe,
  dresser,
  dressingTable,
  mirrorFloor,
  // study
  desk,
  deskL,
  officeChair,
  bookshelf,
  bookcaseLow,
  // kitchen-bath
  kitchenBase,
  kitchenUpper,
  kitchenIsland,
  fridge,
  toilet,
  vanity,
  showerEnclosure,
  bathtub,
  washer,
  // decor
  plantPot,
  plantDesk,
  lampTable,
  floorLamp,
  monitorSetup,
  coffeeMachine,
  wallArt,
  acWall,
  catTree,
]
