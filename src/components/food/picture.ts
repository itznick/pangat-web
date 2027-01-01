/** Which drawing and colours a dish gets. Picked from its name, so every restaurant's menu has pictures without uploading a photo. */
export type PlateShape = "heap" | "bun" | "cup" | "rounds" | "fold"
export interface PlatePicture { shape: PlateShape; colours: [main: string, second: string, garnish: string] }

const p = (shape: PlateShape, main: string, second: string, garnish: string): PlatePicture => ({ shape, colours: [main, second, garnish] })
const RED = p("heap", "#C8401C", "#F0A43A", "#5B8F3A")

// first match wins: drinks and breads before the words they share with curries ("masala chai", "misal pav")
const RULES: [RegExp, PlatePicture][] = [
  [/lassi|chaas|chhaas|buttermilk|milk\b|milkshake|piyush/i, p("cup", "#F3E7CF", "#D9BF8C", "#FFFFFF")],
  [/kokum|sharbat|rose|strawberry|berry|watermelon|sol kadhi/i, p("cup", "#A81E4C", "#D9527B", "#F3B4C6")],
  [/lime|lemon|nimbu|mojito|mint|matcha|green tea|aam panna/i, p("cup", "#9DB63A", "#6F8A25", "#E4EFB6")],
  [/mango|orange|juice|soda/i, p("cup", "#F0A12B", "#C97A12", "#FFE0A3")],
  [/chai|tea\b|coffee|latte|espresso|cappuccino|mocha|brew|cocoa|hot chocolate/i, p("cup", "#B4723A", "#8A4E22", "#E2B27E")],
  [/soup|rasam|sambar|dal\b|daal/i, p("cup", "#E0A12E", "#B97A17", "#7DA145")],
  [/bun\b|burger|sandwich|toast|croissant|brun|kulcha|slider|cookie|cake|pastry|brownie|donut|muffin/i, p("bun", "#D98B3A", "#F6D9A8", "#FFF4D8")],
  [/dosa|uttapam|chilla|paratha|roti|naan|chapati|bhakri|thalipeeth|pancake|wrap|roll|frankie|quesadilla|pizza/i, p("fold", "#D99A45", "#B8742A", "#F3D29A")],
  [/misal|missal|usal/i, RED],
  [/egg|omelette|omelet|bhurji|anda/i, p("heap", "#F3B62C", "#FFF3C9", "#C8401C")],
  [/vada|wada|pakoda|pakora|bhajiya|bhajji|samosa|cutlet|tikki|manchurian|kebab|idli|momo|dumpling|gulab|rasgulla|ladoo|modak|65\b|lollipop/i, p("rounds", "#C98A2C", "#E9C27A", "#4E8F45")],
  [/khichdi|curd rice|sabudana|rice|upma|oats|porridge|cheesecake|kheer|raita|pasta|noodle/i, p("heap", "#EFE6D2", "#C98A2C", "#4E8F45")],
  [/poha|biryani|pulao|pulav|sheera|corn|fries|chips|nachos/i, p("heap", "#F2C230", "#D98A12", "#3E8E41")],
  [/paneer|butter chicken|tikka|korma|makhani|mutter/i, p("heap", "#E8782A", "#FFE9C4", "#5B8F3A")],
  [/salad|palak|saag|veg(gie|etable)|bhindi|hariyali|sprout/i, p("heap", "#5F9A3C", "#9CC764", "#D9482B")],
  [/chicken|mutton|fish|prawn|keema|lamb|meat/i, p("heap", "#A4501F", "#E0A25A", "#5B8F3A")],
  [/curry|masala|sabzi|sabji|bhaji|gravy|chole|rajma/i, RED],
]
const REST: PlatePicture[] = [
  p("heap", "#E39A2E", "#F7DDA4", "#4E8F45"),
  p("rounds", "#B9662C", "#E5B577", "#5B8F3A"),
  p("heap", "#7FA247", "#DCE8B0", "#C8401C"),
  RED,
]

export function pictureFor(name: string): PlatePicture {
  for (const [words, picture] of RULES) if (words.test(name)) return picture
  let n = 0
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) % 9973
  return REST[n % REST.length]
}
