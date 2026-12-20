// Made by tools/connector_vocab.js from the app's own lists (src/js/00-constants.js, 06-tea.js). Don't edit by hand.
export default {
 "note": "Generated from src/js/00-constants.js and src/js/06-tea.js by tools/connector_vocab.js. Do not edit by hand.",
 "coffeeMethods": [
  "Espresso",
  "Pour Over",
  "French Press",
  "Moka Pot",
  "Aeropress",
  "Cold Brew",
  "OXO Rapid Brewer",
  "Phin",
  "Instant",
  "Café"
 ],
 "teaMethods": [
  "Western",
  "Gongfu",
  "Simmered",
  "Matcha",
  "Cold Steep"
 ],
 "methods": {
  "Espresso": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Pull (g)",
   "time": "Time (s)",
   "extras": [
    "sub"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": [
    "Ristretto",
    "Lungo",
    "Turbo",
    "Soup",
    "Allongé",
    "Salami"
   ]
  },
  "Pour Over": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Total time (s)",
   "extras": [
    "sub",
    "brewer",
    "temp"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": [
    "Iced"
   ]
  },
  "French Press": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Total time (s)",
   "extras": [
    "temp"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Aeropress": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Total time (s)",
   "extras": [
    "temp",
    "inverted"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Moka Pot": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Time (s)",
   "extras": [
    "heat",
    "preheated"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Cold Brew": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Steep (hours)",
   "extras": [
    "sub"
   ],
   "unit": "h",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": [
    "Immersion",
    "Slow drip"
   ]
  },
  "OXO Rapid Brewer": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Steep (s)",
   "extras": [
    "sub",
    "temp"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": [
    "Hot",
    "Cold"
   ]
  },
  "Instant": {
   "kind": "coffee",
   "dose": "Coffee (g)",
   "yield": "Water (g)",
   "time": "Time (s)",
   "extras": [
    "sub",
    "temp"
   ],
   "unit": "s",
   "noGrind": true,
   "noTime": true,
   "noNumbers": false,
   "noRoastDate": true,
   "kinds": [
    "Iced"
   ]
  },
  "Phin": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Water (g)",
   "time": "Drip time (s)",
   "extras": [
    "sub",
    "temp",
    "press",
    "condensed"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": [
    "Iced"
   ]
  },
  "Café": {
   "kind": "coffee",
   "dose": "Dose (g)",
   "yield": "Drink (g)",
   "time": "Time (s)",
   "extras": [
    "sub"
   ],
   "unit": "s",
   "noGrind": true,
   "noTime": true,
   "noNumbers": true,
   "noRoastDate": true,
   "kinds": [
    "Latte",
    "Iced latte",
    "Cappuccino",
    "Flat white",
    "Cortado",
    "Americano",
    "Espresso",
    "Mocha",
    "Drip coffee",
    "Cold brew"
   ]
  },
  "Western": {
   "kind": "tea",
   "dose": "Leaf (g)",
   "yield": "Water (ml)",
   "time": "Steep (s)",
   "extras": [
    "teabag",
    "temp",
    "steeps",
    "mix"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Gongfu": {
   "kind": "tea",
   "dose": "Leaf (g)",
   "yield": "Water (ml)",
   "time": "Steep (s)",
   "extras": [
    "temp",
    "rinse",
    "steeps",
    "mix"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Simmered": {
   "kind": "tea",
   "dose": "Leaf (g)",
   "yield": "Water (ml)",
   "time": "Minutes",
   "extras": [
    "milk",
    "mix"
   ],
   "unit": "m",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Matcha": {
   "kind": "tea",
   "dose": "Matcha (g)",
   "yield": "Water (ml)",
   "time": "Whisk (s)",
   "extras": [
    "style",
    "milk",
    "temp",
    "mix"
   ],
   "unit": "s",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  },
  "Cold Steep": {
   "kind": "tea",
   "dose": "Leaf (g)",
   "yield": "Water (ml)",
   "time": "Hours",
   "extras": [
    "mix"
   ],
   "unit": "h",
   "noGrind": false,
   "noTime": false,
   "noNumbers": false,
   "noRoastDate": false,
   "kinds": []
  }
 },
 "taste": [
  {
   "key": "acidity",
   "label": "Acidity",
   "words": [
    "Flat",
    "Balanced",
    "Bright"
   ]
  },
  {
   "key": "sweetness",
   "label": "Sweetness",
   "words": [
    "Dry",
    "Sweet",
    "Syrupy"
   ]
  },
  {
   "key": "body",
   "label": "Body",
   "words": [
    "Thin",
    "Medium",
    "Heavy"
   ]
  },
  {
   "key": "finish",
   "label": "Finish",
   "words": [
    "Short",
    "Clean",
    "Lingering"
   ]
  },
  {
   "key": "bitterness",
   "label": "Bitterness",
   "words": [
    "Clean",
    "Noticeable",
    "Harsh"
   ]
  },
  {
   "key": "balance",
   "label": "Clarity",
   "words": [
    "Muddy",
    "Clear",
    "Crystal clear"
   ]
  }
 ],
 "teaTaste": [
  {
   "key": "acidity",
   "label": "Astringency",
   "words": [
    "Soft",
    "Some grip",
    "Drying"
   ]
  },
  {
   "key": "sweetness",
   "label": "Sweetness",
   "words": [
    "Dry",
    "Sweet",
    "Honeyed"
   ]
  },
  {
   "key": "body",
   "label": "Body",
   "words": [
    "Thin",
    "Medium",
    "Thick"
   ]
  },
  {
   "key": "finish",
   "label": "Finish",
   "words": [
    "Short",
    "Clean",
    "Lingering"
   ]
  },
  {
   "key": "bitterness",
   "label": "Bitterness",
   "words": [
    "Clean",
    "Noticeable",
    "Harsh"
   ]
  },
  {
   "key": "balance",
   "label": "Clarity",
   "words": [
    "Muddy",
    "Clear",
    "Crystal clear"
   ]
  }
 ],
 "notes": [
  [
   "Blueberry",
   "Fruity",
   "Berry"
  ],
  [
   "Raspberry",
   "Fruity",
   "Berry"
  ],
  [
   "Strawberry",
   "Fruity",
   "Berry"
  ],
  [
   "Blackberry",
   "Fruity",
   "Berry"
  ],
  [
   "Blackcurrant",
   "Fruity",
   "Berry"
  ],
  [
   "Lemon",
   "Fruity",
   "Citrus"
  ],
  [
   "Lime",
   "Fruity",
   "Citrus"
  ],
  [
   "Orange",
   "Fruity",
   "Citrus"
  ],
  [
   "Grapefruit",
   "Fruity",
   "Citrus"
  ],
  [
   "Bergamot",
   "Fruity",
   "Citrus"
  ],
  [
   "Peach",
   "Fruity",
   "Stone fruit"
  ],
  [
   "Apricot",
   "Fruity",
   "Stone fruit"
  ],
  [
   "Cherry",
   "Fruity",
   "Stone fruit"
  ],
  [
   "Plum",
   "Fruity",
   "Stone fruit"
  ],
  [
   "Mango",
   "Fruity",
   "Tropical"
  ],
  [
   "Pineapple",
   "Fruity",
   "Tropical"
  ],
  [
   "Passion fruit",
   "Fruity",
   "Tropical"
  ],
  [
   "Lychee",
   "Fruity",
   "Tropical"
  ],
  [
   "Raisin",
   "Fruity",
   "Dried fruit"
  ],
  [
   "Date",
   "Fruity",
   "Dried fruit"
  ],
  [
   "Fig",
   "Fruity",
   "Dried fruit"
  ],
  [
   "Prune",
   "Fruity",
   "Dried fruit"
  ],
  [
   "Apple",
   "Fruity",
   "Orchard"
  ],
  [
   "Pear",
   "Fruity",
   "Orchard"
  ],
  [
   "Grape",
   "Fruity",
   "Orchard"
  ],
  [
   "Jasmine",
   "Floral",
   "Blossom"
  ],
  [
   "Rose",
   "Floral",
   "Blossom"
  ],
  [
   "Orange blossom",
   "Floral",
   "Blossom"
  ],
  [
   "Lavender",
   "Floral",
   "Blossom"
  ],
  [
   "Black tea",
   "Floral",
   "Tea"
  ],
  [
   "Earl Grey",
   "Floral",
   "Tea"
  ],
  [
   "Chamomile",
   "Floral",
   "Tea"
  ],
  [
   "Hibiscus",
   "Floral",
   "Tea"
  ],
  [
   "Brown sugar",
   "Sweet",
   "Sugars"
  ],
  [
   "Caramel",
   "Sweet",
   "Sugars"
  ],
  [
   "Honey",
   "Sweet",
   "Sugars"
  ],
  [
   "Maple",
   "Sweet",
   "Sugars"
  ],
  [
   "Molasses",
   "Sweet",
   "Sugars"
  ],
  [
   "Vanilla",
   "Sweet",
   "Confection"
  ],
  [
   "Toffee",
   "Sweet",
   "Confection"
  ],
  [
   "Marshmallow",
   "Sweet",
   "Confection"
  ],
  [
   "Candy",
   "Sweet",
   "Confection"
  ],
  [
   "Almond",
   "Nutty & cocoa",
   "Nuts"
  ],
  [
   "Hazelnut",
   "Nutty & cocoa",
   "Nuts"
  ],
  [
   "Peanut",
   "Nutty & cocoa",
   "Nuts"
  ],
  [
   "Walnut",
   "Nutty & cocoa",
   "Nuts"
  ],
  [
   "Milk chocolate",
   "Nutty & cocoa",
   "Cocoa"
  ],
  [
   "Dark chocolate",
   "Nutty & cocoa",
   "Cocoa"
  ],
  [
   "Cocoa nib",
   "Nutty & cocoa",
   "Cocoa"
  ],
  [
   "Cinnamon",
   "Spice",
   "Warm spice"
  ],
  [
   "Clove",
   "Spice",
   "Warm spice"
  ],
  [
   "Nutmeg",
   "Spice",
   "Warm spice"
  ],
  [
   "Cardamom",
   "Spice",
   "Warm spice"
  ],
  [
   "Black pepper",
   "Spice",
   "Savory"
  ],
  [
   "Anise",
   "Spice",
   "Savory"
  ],
  [
   "Ginger",
   "Spice",
   "Savory"
  ],
  [
   "Malt",
   "Roasted & earthy",
   "Grain"
  ],
  [
   "Toast",
   "Roasted & earthy",
   "Grain"
  ],
  [
   "Cereal",
   "Roasted & earthy",
   "Grain"
  ],
  [
   "Tobacco",
   "Roasted & earthy",
   "Smoky"
  ],
  [
   "Smoke",
   "Roasted & earthy",
   "Smoky"
  ],
  [
   "Cedar",
   "Roasted & earthy",
   "Smoky"
  ],
  [
   "Earthy",
   "Roasted & earthy",
   "Earthy"
  ],
  [
   "Forest floor",
   "Roasted & earthy",
   "Earthy"
  ],
  [
   "Mushroom",
   "Roasted & earthy",
   "Earthy"
  ],
  [
   "Red wine",
   "Fermented",
   "Winey"
  ],
  [
   "Rum",
   "Fermented",
   "Winey"
  ],
  [
   "Whiskey",
   "Fermented",
   "Winey"
  ],
  [
   "Fermented fruit",
   "Fermented",
   "Funky"
  ],
  [
   "Yogurt",
   "Fermented",
   "Funky"
  ],
  [
   "Boozy",
   "Fermented",
   "Funky"
  ],
  [
   "Sour",
   "Tastes off",
   "Under-extracted"
  ],
  [
   "Sharp",
   "Tastes off",
   "Under-extracted"
  ],
  [
   "Salty",
   "Tastes off",
   "Under-extracted"
  ],
  [
   "Grassy",
   "Tastes off",
   "Under-extracted"
  ],
  [
   "Thin",
   "Tastes off",
   "Under-extracted"
  ],
  [
   "Bitter",
   "Tastes off",
   "Over-extracted"
  ],
  [
   "Harsh",
   "Tastes off",
   "Over-extracted"
  ],
  [
   "Ashy",
   "Tastes off",
   "Over-extracted"
  ],
  [
   "Drying",
   "Tastes off",
   "Over-extracted"
  ],
  [
   "Burnt",
   "Tastes off",
   "Over-extracted"
  ],
  [
   "Papery",
   "Tastes off",
   "Stale"
  ],
  [
   "Woody",
   "Tastes off",
   "Stale"
  ],
  [
   "Flat",
   "Tastes off",
   "Stale"
  ]
 ],
 "teaTypes": [
  "Green",
  "White",
  "Yellow",
  "Oolong",
  "Black",
  "Pu-erh",
  "Matcha",
  "Herbal"
 ],
 "phinPresses": [
  "Gravity",
  "Screw-down"
 ]
};
