import type { CatalogItemDef } from '../types.js'
import { bedDouble } from './bedroom/bed-double.js'
import { nightstand } from './bedroom/nightstand.js'
import { wardrobe } from './bedroom/wardrobe.js'
import { lampTable } from './decor/lamp-table.js'
import { monitorSetup } from './decor/monitor-setup.js'
import { plantPot } from './decor/plant-pot.js'
import { wallArt } from './decor/wall-art.js'
import { diningChair } from './dining/dining-chair.js'
import { diningTable } from './dining/dining-table.js'
import { fridge } from './kitchen-bath/fridge.js'
import { kitchenBase } from './kitchen-bath/kitchen-base.js'
import { kitchenUpper } from './kitchen-bath/kitchen-upper.js'
import { toilet } from './kitchen-bath/toilet.js'
import { vanity } from './kitchen-bath/vanity.js'
import { armchair } from './living/armchair.js'
import { coffeeTable } from './living/coffee-table.js'
import { rug } from './living/rug.js'
import { sofa3seat } from './living/sofa-3seat.js'
import { sofaL } from './living/sofa-l.js'
import { tvStand } from './living/tv-stand.js'
import { tvWall } from './living/tv-wall.js'
import { doorSingle } from './openings/door-single.js'
import { doorSliding } from './openings/door-sliding.js'
import { windowFloor } from './openings/window-floor.js'
import { windowStandard } from './openings/window-standard.js'
import { bookshelf } from './study/bookshelf.js'
import { desk } from './study/desk.js'
import { officeChair } from './study/office-chair.js'

// The sidebar and catalog queries use this order.
export const CATALOG_ITEMS: readonly CatalogItemDef[] = [
  // openings
  doorSingle,
  doorSliding,
  windowStandard,
  windowFloor,
  // living
  sofa3seat,
  sofaL,
  armchair,
  coffeeTable,
  tvStand,
  tvWall,
  rug,
  // dining
  diningTable,
  diningChair,
  // bedroom
  bedDouble,
  nightstand,
  wardrobe,
  // study
  desk,
  officeChair,
  bookshelf,
  // kitchen-bath
  kitchenBase,
  kitchenUpper,
  fridge,
  toilet,
  vanity,
  // decor
  plantPot,
  lampTable,
  monitorSetup,
  wallArt,
]
