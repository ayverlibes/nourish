# Calorie Tracker

A calorie and macro tracker: a black, open board for the day's food, with calories left up top and eaten and burned beside it.

**Live:** https://ayverlibes.github.io/nourish/

- **Calories left = projected burn − target deficit − eaten.** Projected burn is a full day of resting energy (the highest
  reading from the past week in Apple Health, or today's pace, or a profile estimate) plus the active energy earned so far.
  A fixed "goal + active energy" mode is in Settings.
- **Log food** with the + button or a meal's *Add food*: built-in basics, **USDA FoodData Central** and **Open Food Facts**,
  or nutrition by hand; servings or grams. Tap an entry to edit or remove it. An empty meal can **repeat** the last time it
  was logged.
- **Remembers foods** in *My foods* (star favourites) for one-tap logging.
- **Macros** (protein, carbs, fat) plus fiber, sugar and sodium against targets, **Fill the gaps** suggestions, and a
  **7-day** chart with each day's budget.
- **Apple Health** via an iPhone Shortcut that opens
  `https://ayverlibes.github.io/nourish/#health?date=YYYY-MM-DD&resting=…&active=…&steps=…`.
  Step-by-step instructions are in the app under **Settings → Apple Health**.
- **Private sync**: data stays on the device and, once a fine-grained token (Contents: read & write on that repo only)
  is added under **Settings → Sync & data**, is saved as `calories.json` in the private repository `my-tracker-data`.
  This repository holds only code.
- Installable: Safari → Share → **Add to Home Screen**.

## Develop

```
yarn install
yarn dev
```

Pushes to `main` build and deploy to GitHub Pages (`.github/workflows/deploy.yml`).
