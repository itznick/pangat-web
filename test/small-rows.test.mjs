import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { goLiveSummary } from '../src/lib/goLive.ts'
import { compatibleUnits } from '../src/lib/units.ts'

describe('T-110: go-live checklist line', () => {
  const step = (required, status) => ({ required, status })
  it('counts required and optional steps apart, so the numbers add up', () => {
    const steps = [...Array(3)].map(() => step(true, 'DONE')).concat([...Array(8)].map(() => step(true, 'TODO')), [step(false, 'TODO')])
    assert.equal(goLiveSummary(steps), '3 of 12 steps done. 8 required steps left, plus 1 optional.')
  })
  it('uses the singular and says when only optional steps are left', () => {
    assert.equal(goLiveSummary([step(true, 'DONE'), step(true, 'TODO')]), '1 of 2 steps done. 1 required step left.')
    assert.equal(goLiveSummary([step(true, 'DONE'), step(false, 'TODO')]), '1 of 2 steps done. All required steps are done; 1 optional left.')
  })
})

describe('T-111: recipe units', () => {
  it('offers only units the server can convert to', () => {
    assert.deepEqual(compatibleUnits('KG'), ['KG', 'GRAM'])
    assert.deepEqual(compatibleUnits('ML'), ['LITRE', 'ML'])
    assert.deepEqual(compatibleUnits('PIECE'), ['PIECE'])
    assert.deepEqual(compatibleUnits('PACKET'), ['PACKET'])
  })
})
