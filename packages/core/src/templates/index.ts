import type { SceneDocument } from '@traceroom/schema'
import { createBlankRoomDoc } from './blank.js'
import { createCompactLoftDoc } from './compact-loft.js'
import { createOpenLPlanDoc } from './open-l-plan.js'
import { createStarterStudioDoc } from './studio.js'
import { createThreeBedroomDoc } from './three-bedroom.js'
import { createTwoBedroomDoc } from './two-bedroom.js'

export type StarterTemplateId =
  | 'studio'
  | 'blank'
  | 'two_bedroom'
  | 'three_bedroom'
  | 'open_l_plan'
  | 'compact_loft'

export interface StarterTemplateMeta {
  id: StarterTemplateId
  name: string
  subtitle: string
  create: () => SceneDocument
}

export const STARTER_TEMPLATES: readonly StarterTemplateMeta[] = [
  {
    id: 'studio',
    name: '45㎡ 一居示范',
    subtitle: '起居室 + 静谧主卧',
    create: createStarterStudioDoc,
  },
  {
    id: 'blank',
    name: '空白标准房',
    subtitle: '5m × 4m 毛坯起点',
    create: createBlankRoomDoc,
  },
  {
    id: 'two_bedroom',
    name: '78㎡ 两室一厅',
    subtitle: '客餐厅分区 + 南向飘窗',
    create: createTwoBedroomDoc,
  },
  {
    id: 'three_bedroom',
    name: '108㎡ 三室两厅',
    subtitle: '入户双开门 + 独立书房',
    create: createThreeBedroomDoc,
  },
  {
    id: 'open_l_plan',
    name: '62㎡ L 型客餐厅',
    subtitle: '凹形客厅 + 哑口与承重柱',
    create: createOpenLPlanDoc,
  },
  {
    id: 'compact_loft',
    name: '32㎡ 紧凑开间',
    subtitle: '虚拟分区 + 飘窗卧室',
    create: createCompactLoftDoc,
  },
]

export function createStarterTemplateDoc(id: StarterTemplateId): SceneDocument {
  const found = STARTER_TEMPLATES.find((t) => t.id === id)
  return found ? found.create() : createStarterStudioDoc()
}
