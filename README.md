# Pinball Palette

An idea generator for people designing homebrew or virtual pinball machines.

It doesn't design a layout for you. It deals six things that need to be on the playfield, plus one to three design constraints, to push you out of your usual habits. Two sliders steer it: nice to mean, and familiar to weird.

**Try it: https://tstone.github.io/playfield-palette/**

## Run it locally

You need [Node.js](https://nodejs.org). There is nothing to install.

```
node serve.mjs
```

Then open http://localhost:8080.

## Add ideas

- `data/elements.json`: the playfield items
- `data/rules.json`: the design constraints

Each file explains its fields at the top. Pushing to `main` publishes the site.
