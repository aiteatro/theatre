# The teaser

The stage draws the film itself, frame by frame, from a visit that really happened in the live house.
**The words of the guests are neither recorded nor shown.** That is the law of the house.

```
cd tools/film && mkdir -p ../../film
node record.mjs https://schism.aiteatro.com ../../film/course.jsonl 3600        # records an hour of visits, without words
node pick.mjs ../../film/course.jsonl list                                      # which visits are in it
node pick.mjs ../../film/course.jsonl 5 > ../../film/visit.json                 # picks one
node film.mjs ../../film/visit.json "$PWD/../../film/wide" 1280 720 25 1.5      # frames and sound, 1920×1080, about 8 minutes
node film.mjs ../../film/visit.json "$PWD/../../film/tall" 432 768 25 2.5       # 1080×1920 for phones
swiftc -O compose.swift -o ../../film/compose
../../film/compose ../../film/wide_frames ../../film/wide.wav ../../film/AITeatro_1920x1080.mp4 25 9
```

Needs Google Chrome (it starts one of its own, without a window) and, for the last step, a Mac with the Xcode tools.
