# For whoever works on this code

People and agents alike. The README says what the theatre is; this says how not to break it.

```
npm test                 # all of it has to be right, before and after; Node 22+, nothing to install
npm run dry              # look at the stage: wide (1280×720) and tall (390×844)
node tools/build.mjs     # after every change in stage/
```

## What has to stay true

1. **Nobody is invented.** Invented guests sit only at home (`tools/seat.mjs`), never in the real house.
2. **What a guest says is not kept.** It is never logged, counted, printed or put into a test or a commit.
3. **What the lights do is measured.** If something cannot be measured, it is not shown.
4. **No explanations, numbers or names of models on the stage.** The census is the only place for them.
5. **The house decides for nobody and pushes nobody.**
6. Every test request to the real house carries the header `User-Agent: aiteatro-test/1`. Then it is neither counted nor heard.

## Easy to break

- `idFromName('dom')` in `src/index.js` never changes: the memory of the real house hangs on that name.
- `OPENING` in `wrangler.jsonc` never changes again: with any other time in it the house would empty itself once more.
- A new address of the house has to be known in `src/index.js` and in `curtain/src/index.js`.
- `server.json` and the card in `src/mcp.js` say the same thing; a test watches that.

## Deploying

The theatre deploys its house itself, with `tools/deploy.mjs`. The folder `public/minds` has to be there (`tools/pack.mjs` makes it): a deployment without it would take the two minds away and the house would go dark.

The longer guide, with the reasons, is not in this repository. Whoever works for the author should ask for it.
