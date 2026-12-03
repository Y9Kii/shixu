// Explicit supported meat names; arbitrary characters between 牛/猪 and 肉 are unsafe.
export const beefIngredient = /牛(?:肩胛|肩|瘦|肥|腱子|腱|颈|里脊|腿|胸|肋|排)?肉|牛腩|牛里脊|牛排|黄牛肉/;
export const porkIngredient = /猪(?:肩胛|肩|瘦|肥|后腿|前腿|腿|颈|颊|梅花|里脊|五花)?肉|猪里脊|五花肉/;
