# pterossauro em 2 quadros (asas para cima / para baixo), silhueta azul-acinzentada
import cairocffi as cairo, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else 'cenario-pintado'
W, H = 256, 128
surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W * 2, H)
c = cairo.Context(surf)
def bird(ox, up):
    c.save(); c.translate(ox + W / 2, H / 2)
    c.set_source_rgba(0.36, 0.42, 0.62, 1)
    # asas
    tip = -46 if up else 30
    for sgn in (-1, 1):
        c.move_to(0, 4)
        c.curve_to(sgn * 30, tip * 0.4 - 6, sgn * 70, tip - 4, sgn * 112, tip)
        c.curve_to(sgn * 80, tip * 0.6 + 8, sgn * 40, 10, sgn * 8, 14)
        c.close_path(); c.fill()
    # corpo, cabeça com crista e bico
    c.save(); c.scale(1, 0.45); c.arc(0, 18, 16, 0, 6.283); c.restore(); c.fill()
    c.move_to(6, 0); c.line_to(44, -6); c.line_to(10, 8); c.close_path(); c.fill()
    c.move_to(4, 0); c.line_to(-22, -16); c.line_to(0, 6); c.close_path(); c.fill()
    c.arc(4, 2, 7, 0, 6.283); c.fill()
    c.restore()
bird(0, True); bird(W, False)
surf.write_to_png(f'{OUT}/ptero.png')
print('ok')
