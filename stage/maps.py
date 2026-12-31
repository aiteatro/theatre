# AITeatro · maps.py · Turns the numbers from light.c into four pictures for the page:
# the direct light of both lamps (dA, dB) and the indirect light of both (iA, iB).
#   maps.py <output.f32> <width> <height> <folder/prefix>
import sys
import numpy as np
from PIL import Image

source, W, H, prefix = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
light = np.fromfile(source, np.float32).reshape(H, W, 4)
DIRECT, INDIRECT, GAMMA = 2.5, .08, 2.4  # the brightest value of each; picture.js knows the same three numbers
rng = np.random.default_rng(1)
for k, (name, top, quality) in enumerate((('dA', DIRECT, 95), ('dB', DIRECT, 95), ('iA', INDIRECT, 88), ('iB', INDIRECT, 88))):
    x = 255 * (np.clip(light[..., k], 0, top) / top) ** (1 / GAMMA)
    x = np.clip(x + rng.random(x.shape), 0, 255).astype(np.uint8)
    Image.fromarray(x).save(prefix + name + '.webp', quality=quality, method=6)
