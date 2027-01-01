import test from 'node:test'
import assert from 'node:assert/strict'
import { pictureFor } from '../src/components/food/picture.ts'

test('a dish gets the drawing its name suggests', () => {
  assert.equal(pictureFor('Special Masala Chai').shape, 'cup', 'a drink, even though "masala" is also a curry word')
  assert.equal(pictureFor('Bun Maska & Brun').shape, 'bun')
  assert.equal(pictureFor('Batata Vada Pav').shape, 'rounds')
  assert.equal(pictureFor('Masala Dosa').shape, 'fold')
  assert.equal(pictureFor('Puneri Misal Pav').shape, 'heap')
  assert.notEqual(pictureFor('Kanda Batata Poha').colours[0], pictureFor('Puneri Misal Pav').colours[0])
})

test('a name we do not know still gets a picture, and always the same one', () => {
  for (const name of ['Zunka', 'गरम पाणी', '', 'X'.repeat(300)]) {
    assert.ok(pictureFor(name).colours.every((c) => /^#[0-9A-F]{6}$/i.test(c)))
    assert.deepEqual(pictureFor(name), pictureFor(name))
  }
})
