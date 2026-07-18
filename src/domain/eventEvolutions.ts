import { defineEventEvolutions } from './eventEvolution.js'
import { EventUpcasterChain } from './eventUpcasting.js'

export const eventEvolutions = defineEventEvolutions([])

export const eventUpcasterChain = new EventUpcasterChain()
eventEvolutions.registerUpcasters(eventUpcasterChain)
