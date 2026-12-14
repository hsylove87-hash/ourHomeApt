import random

from PIL import Image

from collector.imaging import save_chunks, stitch


def _tall(h=900, w=120):
    rnd = random.Random(1)
    im = Image.new("RGB", (w, h))
    im.putdata([(rnd.randrange(256), rnd.randrange(256), rnd.randrange(256)) for _ in range(w * h)])
    return im


def test_stitch_removes_scroll_overlap():
    src = _tall()
    parts = [src.crop((0, 0, 120, 400)), src.crop((0, 300, 120, 700)), src.crop((0, 650, 120, 900))]
    out = stitch(parts)
    assert out.size == src.size
    assert list(out.getdata()) == list(src.getdata())


def test_stitch_without_overlap_appends_and_chunks(tmp_path):
    a, b = _tall(300), _tall(200)
    out = stitch([a, b.transpose(Image.FLIP_TOP_BOTTOM)])
    assert out.height == 500
    files = save_chunks(out, tmp_path, max_height=240)
    assert [f.name for f in files] == ["본문이미지_01.jpg", "본문이미지_02.jpg", "본문이미지_03.jpg"]
