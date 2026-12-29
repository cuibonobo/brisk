# Converts PNGs to the premultiplied .rgba files the native tests read. Needs opencv-python-headless and numpy.
import cv2, glob, numpy as np, os, struct
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shots', '*', 'raster', '*.png')
for p in glob.glob(root):
    a = cv2.cvtColor(cv2.imread(p, -1), cv2.COLOR_BGRA2RGBA).astype(np.uint16)
    a[..., :3] = (a[..., :3] * a[..., 3:] + 127) // 255
    with open(p + '.rgba', 'wb') as f: f.write(struct.pack('<II', a.shape[1], a.shape[0]) + a.astype(np.uint8).tobytes())
