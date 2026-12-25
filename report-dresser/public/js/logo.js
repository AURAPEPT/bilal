// Logo Dresser Utility Solutions dessiné en vecteurs (tracé d'après img/dresser-logo.png) et son
// animation d'arrivée : un technicien met son casque, puis un poste gaz (vanne, détendeur, compteur à pistons
// rotatifs, DCVG) se met en service,
// sa conduite mène au logo dont elle devient l'arc blanc ; DRESSER arrive au premier plan, le bleu se resserre
// en bloc et UTILITY SOLUTIONS se place dessous.
// L'animation est entièrement en CSS (voir « arrivée du logo » dans app.css) ; ici, le dessin et le départ.
const ARC = "M10.0 36.1C96.7 29.9 181.9 26.0 268.9 28.5C366.9 31.4 661.7 48.7 718.0 130.0L720 130L720 201L625 201L632.6 195.8C654.8 183.0 679.7 168.0 664.4 139.2C654.9 121.3 618.7 106.8 600.4 100.0C566.6 87.4 536.7 80.8 501.5 74.1C409.5 56.4 323.1 50.2 228.9 48.2C154.7 46.6 83.7 47.9 10.0 54.3Z";
const LETTERS = [
  "M24 182.5L55.5 113H99C116 113 124.5 119 124.2 132.5C123.6 150 103 182.5 69 182.5ZM75.5 129L58.4 166.5H71C85 166.5 94 154 95.4 139C96 133 94 129 87 129Z",
  "M110 182.5L142.3 113H194C207 113 212.2 117 211.3 126C210 138.5 203 146 190 149.7C195.5 152 197 156.5 195.4 162L188.6 182.5H161.4L167.4 165.5C169 160.5 166 158.5 160 158.5H148.4L137 182.5ZM162.4 129L155.4 143.4H168C176 143.4 181 141 182.7 135.5C183.7 131.5 182 129 176 129Z",
  "M198.3 182.6L230.8 113.2L299.0 113.2L291.5 129.1L250.9 129.1L245.4 139.4L280.4 139.4L272.9 155.5L238.4 155.5L232.8 166.7L275.5 166.7L268.1 182.6L198.3 182.6Z",
  "M369 133C371.5 117 362 111 343.5 111C315 111 295 123 294.5 141C294.3 151.5 303 153.5 315 155.3C325 156.8 331 158.5 331 162.5C331 167.5 323 170 316.5 170C310 170 307 166.5 307 161.5H281.8C279 176 286 184.5 306 184.5C337 184.5 359.5 172 360 153.5C360.2 142.5 350 140.5 339 138.5C329.5 136.7 324 135 324 131.5C324 128.5 329 126.7 335 126.7C342 126.7 345 129 344.5 133Z",
  "M449.2 133C451.7 117 442.2 111 423.7 111C395.2 111 375.2 123 374.7 141C374.5 151.5 383.2 153.5 395.2 155.3C405.2 156.8 411.2 158.5 411.2 162.5C411.2 167.5 403.2 170 396.7 170C390.2 170 387.2 166.5 387.2 161.5H362C359.2 176 366.2 184.5 386.2 184.5C417.2 184.5 439.7 172 440.2 153.5C440.4 142.5 430.2 140.5 419.2 138.5C409.7 136.7 404.2 135 404.2 131.5C404.2 128.5 409.2 126.7 415.2 126.7C422.2 126.7 425.2 129 424.7 133Z",
  "M437.4 182.6L469.9 113.2L538.0 113.2L530.6 129.1L490.1 129.1L484.3 139.4L519.5 139.4L511.9 155.5L477.6 155.5L471.7 166.7L514.5 166.7L507.2 182.6L437.4 182.6Z",
  "M516.4 182.5L548.7 113H600.4C613.4 113 618.6 117 617.7 126C616.4 138.5 609.4 146 596.4 149.7C601.9 152 603.4 156.5 601.8 162L595 182.5H567.8L573.8 165.5C575.4 160.5 572.4 158.5 566.4 158.5H554.8L543.4 182.5ZM568.8 129L561.8 143.4H574.4C582.4 143.4 587.4 141 589.1 135.5C590.1 131.5 588.4 129 582.4 129Z"
];
const UTILITY = [
  "M17.2 214H28V248C28 257.5 31 260.5 38.8 260.5C46.5 260.5 49.3 257.5 49.3 248V214H60.2V248C60.2 263 53 270 38.7 270C24.4 270 17.2 263 17.2 248Z",
  "M81.3 268.2L81.3 223.5L64.2 223.5L64.2 213.8L108.1 213.8L108.1 223.5L92.0 223.5L92.0 268.2L81.3 268.2Z",
  "M112.1 268.2L112.1 213.8L122.8 213.8L122.8 268.2L112.1 268.2Z",
  "M130.9 268.2L130.9 213.8L141.5 213.8L141.5 259.2L169.0 259.2L169.0 268.2L130.9 268.2Z",
  "M173.6 268.2L173.6 213.8L184.6 213.8L184.6 268.2L173.6 268.2Z",
  "M188 214H232V223.4H215.6V268.3H205V223.4H188Z",
  "M232.5 214H244.3L255.7 237.5L267.2 214H279L261.2 248.5V268.3H250.2V248.5Z",
  "M341.8 229.5H331.6C330.8 224 327.5 221.3 320.8 221.3C314.5 221.3 310.6 223.8 310.6 227.6C310.6 232 314.5 233.3 324 235.6C337.5 238.8 343.8 242.5 343.8 253C343.8 264 335.5 270.2 322 270.2C307.5 270.2 299.4 264 299.2 251.8H309.6C310 258 314 261.2 322 261.2C329 261.2 333.2 258.4 333.2 254C333.2 249.3 329.5 247.8 319 245.2C306.5 242.2 300.4 238.5 300.4 228.8C300.4 218.6 308 212.7 321 212.7C334 212.7 341.4 218.5 341.8 229.5Z",
  "M373.5 270.0C355.4 270.0 347.2 256.6 347.2 239.8C347.2 222.7 357.8 213.0 374.5 213.0C392.0 213.0 399.2 225.6 399.2 241.6C399.2 257.9 390.7 270.0 373.5 270.0ZM373.5 260.5C385.1 260.5 388.4 250.3 388.4 240.7C388.4 231.9 384.1 221.5 373.8 221.5C363.7 221.5 358.0 231.4 358.0 240.5C358.0 250.2 362.3 260.5 373.5 260.5Z",
  "M406.3 268.2L406.3 213.8L417.0 213.8L417.0 259.2L444.3 259.2L444.3 268.2L406.3 268.2Z",
  "M450 214H460.8V248C460.8 257.5 463.8 260.5 471.6 260.5C479.3 260.5 482.1 257.5 482.1 248V214H493V248C493 263 485.8 270 471.5 270C457.2 270 450 263 450 248Z",
  "M513.7 268.2L513.7 223.5L496.7 223.5L496.7 213.8L540.6 213.8L540.6 223.5L524.6 223.5L524.6 268.2L513.7 268.2Z",
  "M544.6 268.2L544.6 213.8L555.4 213.8L555.4 268.2L544.6 268.2Z",
  "M587.0 270.0C569.7 270.0 560.9 257.4 560.9 240.9C560.9 224.3 569.7 212.9 586.9 212.9C604.3 212.9 612.7 223.9 612.7 240.7C612.7 257.3 604.9 270.0 587.0 270.0ZM602.0 241.1C602.0 232.0 597.7 221.5 587.2 221.5C576.5 221.5 571.6 232.0 571.6 241.2C571.6 250.4 576.1 260.5 586.7 260.5C598.2 260.5 602.0 251.0 602.0 241.1Z",
  "M620 214H631.4L652.8 249V214H663.4V268.3H652.2L630.6 233.4V268.3H620Z",
  "M711.4 229.5H701.2C700.4 224 697.1 221.3 690.4 221.3C684.1 221.3 680.2 223.8 680.2 227.6C680.2 232 684.1 233.3 693.6 235.6C707.1 238.8 713.4 242.5 713.4 253C713.4 264 705.1 270.2 691.6 270.2C677.1 270.2 669 264 668.8 251.8H679.2C679.6 258 683.6 261.2 691.6 261.2C698.6 261.2 702.8 258.4 702.8 254C702.8 249.3 699.1 247.8 688.6 245.2C676.1 242.2 670 238.5 670 228.8C670 218.6 677.6 212.7 690.6 212.7C703.6 212.7 711 218.5 711.4 229.5Z"
];

const path = (cls, from, step) => (d, i) => `<path class="${cls}" style="animation-delay:calc((var(--t) + ${(from + i * step).toFixed(3)}s) * var(--v))" d="${d}"/>`;

// Poste gaz simplifié, dessiné dans le repère du logo : la conduite est à la hauteur et à l'épaisseur de l'arc
// (y 36 à 54) et s'arrête où il commence (x = 10). X0 : milieu du poste, assez loin à gauche pour sortir de l'écran.
const X0 = -1150, VALVE = -255, RISER = -316;
const at = (x, y, inner) => `<g transform="translate(${x} ${y})">${inner}</g>`;
const pop = (delay, inner) => `<g class="lg-q" style="animation-delay:calc(${delay}s * var(--v))">${inner}</g>`;
const LOBES = 'M-19-15A15 15 0 1 0-19 15C-10 15-8 12 0 12S10 15 19 15A15 15 0 1 0 19-15C10-15 8-12 0-12S-10-15-19-15Z';
// textes de la scène en tracés relatifs, centrés (Barlow Semi Condensed 700) : bien plus légers à animer que du texte
const DIGITS = [
  'm-6.5-6.1l-0-8.8q-0-2.9 1.7-4.6q1.8-1.8 4.8-1.8q3 0 4.7 1.8q1.8 1.7 1.8 4.7l0 8.7q0 2.9-1.8 4.7q-1.7 1.7-4.7 1.7q-3 0-4.8-1.7q-1.7-1.8-1.7-4.8zm8.8 .2l0-9.2q0-1.2-.6-1.8q-.7-.7-1.7-.7q-1.1-0-1.7 .7q-.6 .7-.6 1.8l-0 9.2q-0 1.2 .6 1.9q.6 .7 1.7 .7q1 0 1.7-.7q.6-.7 .6-1.9z',
  'm0-21l3.6 0q.2 0 .3 .1q.1 .1 .1 .3l0 20.2q0 .2-.1 .3q-.1 .1-.3 .1l-3.5 0q-.1 0-.2-.1q-.1-.1-.1-.3l-0-16.1q-0-.1-.1-.1q-0-.1-.1-0l-4.9 1.5q-0 0-.1 0q-.1 0-.2-.1q-.1-.1-.1-.2l0-3.1q0-.3 .3-.4l5-2q.2-.1 .4-.1z',
  'm-1-3.6l7.3-0q.2-0 .3 .1q.1 .1 .1 .2l0 2.9q0 .2-.1 .3q-.1 .1-.3 .1l-12.4 0q-.2 0-.3-.1q-.1-.1-.1-.3l0-2.8q0-.3 .2-.5q4.1-4.6 6.1-7.2q2.3-2.8 2.3-4.4q-0-1.1-.6-1.7q-.6-.6-1.6-.6q-1-0-1.6 .6q-.6 .6-.6 1.6l-0 1q-0 .2-.1 .3q-.1 .1-.3 .1l-3.5-0q-.2-0-.3-.1q-.1-.2-.1-.3l0-1.4q.1-1.6 1-2.9q.8-1.2 2.3-1.9q1.4-.6 3.3-.6q1.8-0 3.3 .7q1.5 .8 2.2 2.1q.8 1.4 .8 3q0 1.4-.5 2.8q-.6 1.4-1.8 2.9q-1.4 1.8-4.5 5.2l-.6 .7q-.1 0-0 .1q-0 .1 .1 .1z',
  'm6.3-6.8q0 1.7-.3 2.6q-.4 2.1-2.1 3.3q-1.6 1.1-4 1.1q-2.4 0-4.1-1.2q-1.7-1.2-2.1-3.3q-.3-.8-.3-2.1q-0-.4 .3-.4l3.5 0q.4 0 .4 .4q0 .7 .2 1.4q.2 .7 .7 1.2q.6 .4 1.4 .4q.8 0 1.3-.4q.5-.4 .7-1.1q.3-.9 .3-2.1q0-1.5-.3-2.3q-.3-.7-.8-1q-.5-.4-1.2-.4q-.5-0-1.3 .6q-.1 .1-.3 .1q-.1-0-.2-.2l-1.8-2.2q-.1-.1-.1-.2q-0-.1 .1-.3l4.4-4.3q.1-.1 .1-.1q-.1-.1-.2-.1l-6.5 0q-.1 0-.2-.1q-.2-.1-.2-.2l0-2.9q0-.2 .2-.3q.1-.1 .2-.1l11.8 0q.1 0 .2 .1q.1 .1 .1 .3l0 3.1q0 .3-.2 .5l-3.8 4q-.1 0-.1 .1q0 0 .1 .1q1.4 .1 2.4 1q1 .9 1.3 2.4q.4 1.2 .4 2.7z',
  'm7.1-8.8l0 3.1q0 .2-.1 .3q-.1 .1-.2 .1l-1.1-0q-.2-0-.2 .1l0 4.8q0 .2-.1 .3q-.1 .1-.2 .1l-3.4 0q-.2 0-.3-.1q-.1-.1-.1-.3l-0-4.8q-0-.1-.2-.1l-8.1-0q-.2-0-.3-.1q-.1-.1-.1-.3l-0-2.4q-0-.2 .1-.5l4.5-12.1q.1-.3 .5-.3l3.7 0q.4 0 .3 .4l-4.3 11.3q-0 .2 .1 .2l3.6-.1q.2 0 .2-.1l-0-3.4q-0-.2 .1-.3q.1-.1 .3-.1l3.4 0q.1 0 .2 .1q.1 .1 .1 .3l0 3.4q0 .2 .2 .2l1.1-.1q.1 0 .2 .2q.1 .1 .1 .2z',
  'm6.6-6.6q0 1.4-.2 2.3q-.4 2.1-2.1 3.3q-1.7 1.2-4.2 1.2q-2.4 0-4-1.1q-1.6-1.1-2.2-3.3q-.2-.7-.2-1.3l-0-0q-0-.3 .3-.3l3.6-0q.3-0 .4 .3q0 .4 .1 .5q.2 .8 .7 1.2q.6 .4 1.3 .4q.8-0 1.3-.4q.6-.5 .8-1.2q.2-.7 .2-1.6q-0-.9-.2-1.6q-.2-.7-.7-1.1q-.6-.4-1.3-.4q-.8-0-1.4 .3q-.6 .4-.8 .9q-.1 .3-.4 .3l-3.6 0q-.1 0-.2-.1q-.1-.1-.1-.2l-0-12.1q-0-.2 .1-.3q.1-.1 .2-.1l11.8 0q.1 0 .2 .1q.1 .1 .1 .3l0 2.9q0 .1-.1 .2q-.1 .1-.2 .1l-7.8 0q-.1 0-.1 .2l-0 4.8q-0 0 0 .1q.1 0 .2-.1q1.2-1 3-1q2 0 3.4 1.2q1.4 1.2 1.8 3.2q.3 .9 .3 2.4z',
  'm6.7-6.6q-0 1.1-.3 2.3q-.4 2.1-2.1 3.3q-1.6 1.2-4.1 1.2q-2.4 0-4.1-1.1q-1.6-1.2-2.1-3.3q-.3-1.3-.3-2.2l-.1-9.4q0-2.5 1.8-4q1.8-1.4 4.6-1.4q2.8-0 4.5 1.4q1.7 1.5 1.7 3.9l0 .9q0 .2-.1 .3q-.1 .1-.2 .1l-3.5-0q-.2-0-.3-.1q-.1-.2-.1-.3l-0-.4q-0-1-.6-1.6q-.5-.6-1.4-.6q-.9 .1-1.5 .6q-.6 .6-.6 1.6l-0 3.2q-0 .1 0 .1q.1 0 .2-0q1.1-1.2 3.1-1.2q1.9 0 3.3 1.2q1.4 1.1 1.8 3.1q.4 .9 .4 2.4zm-4.3-.2q-0-1-.3-1.7q-.1-.7-.7-1.1q-.5-.4-1.3-.4q-.8 0-1.3 .4q-.5 .4-.7 1.1q-.2 .6-.2 1.8q-0 1 .2 1.7q.1 .7 .7 1.2q.5 .4 1.3 .4q1.7-0 2.1-1.6q.2-.8 .2-1.8z',
  'm-3.9-.4l6.2-16.8q0-.2-.2-.2l-5.1 0q-.2 0-.2 .2l0 1.2q0 .1-.1 .2q-.1 .1-.3 .1l-2.7 0q-.1 0-.2-.1q-.1-.1-.1-.2l-0-4.6q-0-.2 .1-.3q.1-.1 .2-.1l12.7 0q.2 0 .3 .1q.1 .1 .1 .3l-0 3q-0 .2-.1 .4l-6.2 16.9q-.1 .3-.4 .3l-3.7 0q-.5 0-.3-.4z',
  'm6.5-6.1q-0 1.6-.6 2.9q-.8 1.6-2.3 2.5q-1.5 .9-3.6 .9q-2 0-3.6-.8q-1.5-.9-2.3-2.6q-.6-1.3-.6-2.9q0-1.6 .6-3.1q.5-1 1.6-1.7q.1-.1-0-.2q-.9-.6-1.4-1.6q-.7-1.2-.7-2.8q0-1.8 .9-3.1q.8-1.3 2.2-2.1q1.5-.7 3.3-.7q1.8 0 3.2 .7q1.5 .7 2.3 2q.9 1.4 .9 3.2q0 1.6-.7 2.8q-.6 1-1.5 1.6q-.1 .1 0 .2q1.1 .6 1.6 1.7q.7 1.3 .7 3.1zm-8.7-9q-0 .8 .3 1.4q.3 .6 .7 .9q.5 .3 1.2 .3q.6-0 1.2-.3q.5-.3 .7-.9q.2-.5 .3-.8q0-.3 0-.6q0-.7-.2-1.4q-.3-.6-.8-.9q-.5-.4-1.2-.4q-.7 0-1.2 .4q-.5 .3-.7 1q-.3 .5-.3 1.2zm4.5 8.7q-0-.8-.3-1.6q-.5-1.5-2-1.5q-.7 0-1.2 .4q-.5 .4-.8 1.1q-.2 .7-.2 1.5q-0 .9 .3 1.8q.2 .6 .7 1q.5 .3 1.2 .3q.7 0 1.2-.4q.5-.3 .7-.9q.4-.7 .4-1.7z',
  'm-.1 .2q-1.8 0-3.3-.6q-1.4-.7-2.2-1.9q-.8-1.2-.8-2.8l0-.9q0-.1 .1-.3q.1-.1 .3-.1l3.5 0q.1 0 .2 .1q.2 .2 .2 .3l-0 .5q-0 .9 .5 1.5q.6 .6 1.5 .6q1-0 1.6-.6q.6-.6 .6-1.6l-0-3.2q-0-.1-.1-.1q-.1-.1-.1-0q-.6 .6-1.4 .9q-.8 .3-1.7 .3q-2.1-0-3.4-1.1q-1.4-1.2-1.8-3.2l-.1-.2q-.3-.7-.3-2.2q0-1.2 .3-2.3q.4-2.1 2.1-3.3q1.6-1.2 4.2-1.2q2.4-0 4 1.1q1.6 1.2 2.2 3.3q.3 1 .3 2.3l-0 9.3q-0 1.7-.8 2.9q-.8 1.2-2.3 1.9q-1.4 .6-3.3 .6zm2.2-14.4q-0-.8-.3-1.8q-.1-.7-.7-1.2q-.5-.4-1.3-.4q-.8 0-1.3 .4q-.6 .5-.8 1.2q-.2 .9-.2 1.8q-0 1 .2 1.7q.2 .7 .8 1.1q.5 .4 1.3 .4q.8-0 1.3-.4q.5-.4 .7-1.1q.3-.8 .3-1.8z',
];
const LABEL_POSTE = 'm-42.8-12.2q0 1.6-.6 2.8q-.6 1.2-1.8 1.8q-1.2 .7-2.7 .7l-2.7-0q-.1-0-.1 .1l0 6.5q0 .1-.1 .2q-.1 .1-.2 .1l-2.9 0q-.1 0-.2-.1q-.1-.1-.1-.2l-0-16.9q-0-.2 .1-.2q.1-.1 .2-.1l6-0q1.5-0 2.7 .6q1.2 .7 1.8 1.9q.6 1.3 .6 2.8zm-3.5 .1q0-1.1-.6-1.7q-.6-.7-1.5-.7l-2.2 0q-.1 0-.1 .1l0 4.5q0 .2 .1 .2l2.2-0q.9-0 1.5-.7q.6-.6 .6-1.7zm5.1 6.7l0-6.7q0-1.7 .8-2.9q.7-1.3 2-2q1.3-.7 3-.7q1.8 0 3.1 .7q1.3 .7 2 2q.8 1.2 .8 2.9l-0 6.7q-0 1.7-.8 3q-.7 1.2-2 1.9q-1.3 .7-3.1 .7q-1.7 0-3-.7q-1.3-.7-2-2q-.8-1.2-.8-2.9zm8.1 .1l0-6.9q0-1.1-.6-1.8q-.6-.7-1.7-.7q-1 0-1.6 .7q-.6 .7-.6 1.8l-0 6.9q-0 1.1 .6 1.8q.6 .7 1.6 .7q1.1-0 1.7-.7q.6-.7 .6-1.8zm5.4 .6l0-.7q0-.1 .1-.2q.1-.1 .2-.1l2.9 0q.1 0 .2 .1q.1 .1 .1 .2l-0 .5q-0 .9 .6 1.5q.7 .6 1.8 .6q1-0 1.5-.5q.5-.5 .5-1.3q-0-.6-.3-1q-.4-.4-.9-.8q-.6-.3-1.9-1q-1.5-.7-2.4-1.3q-1-.7-1.6-1.7q-.7-1.1-.7-2.5q-0-1.5 .7-2.5q.7-1.1 1.9-1.7q1.3-.6 2.9-.6q1.6 0 2.9 .6q1.3 .7 2.1 1.8q.7 1.2 .7 2.7l-0 .5q-0 .1-.1 .2q-.1 .1-.2 .1l-2.9-0q-.1-0-.2-.1q-.1-.1-.1-.2l0-.5q0-.9-.6-1.5q-.6-.6-1.7-.6q-.9 0-1.4 .5q-.5 .4-.5 1.3q-0 .5 .3 1q.3 .4 .9 .8q.6 .4 1.9 1l.5 .3q1.5 .8 2.3 1.4q.8 .6 1.3 1.5q.6 .9 .6 2.2q-0 2.2-1.6 3.6q-1.5 1.3-4 1.3q-1.8 0-3.1-.6q-1.3-.6-2-1.7q-.7-1.1-.7-2.6zm24.7-12.5l-0 2.4q-0 .2-.1 .3q-.1 0-.2 0l-3.8 0q-.1 0-.1 .2l-0 14q-0 .1-.1 .2q-.1 .1-.2 .1l-3 0q-.1 0-.2-.1q-.1-.1-.1-.2l0-14q0-.2-.1-.2l-3.7 0q-.1 0-.2-0q-.1-.1-.1-.2l0-2.5q0-.1 .1-.2q.1-.1 .2-.1l11.3 0q.1 0 .2 .1q.1 .1 .1 .2zm12.3 2.7l-6.7 0q-.1 0-.1 .1l-0 3.9q-0 .2 .1 .2l4.2-0q.1-0 .2 .1q.1 0 .1 .2l-0 2.4q-0 .1-.1 .2q-.1 .1-.2 .1l-4.2-0q-.1-0-.1 .1l-0 4q-0 .2 .1 .2l6.7-0q.1-0 .2 .1q.1 0 .1 .2l0 2.4q0 .1-.1 .2q-.1 .1-.2 .1l-10 0q-.2 0-.3-.1q-0-.1-0-.2l-0-16.9q-0-.1 0-.2q.1-.1 .3-.1l10 0q.1 0 .2 .1q.1 .1 .1 .2l0 2.4q0 .2-.1 .2q-.1 .1-.2 .1zm7.1 9.2l0-7q0-1.6 .8-2.8q.7-1.3 2-1.9q1.3-.7 3-.7q1.6 0 3 .7q1.3 .6 2 1.8q.7 1.2 .7 2.7l-0 .5q-0 .2-.1 .3q-.1 0-.2 0l-2.9 0q-.2 0-.2-0q-.1-.1-.1-.3l-0-.5q-0-.9-.6-1.6q-.6-.6-1.6-.6q-1 0-1.6 .7q-.7 .6-.7 1.7l0 7.1q0 1.1 .7 1.7q.6 .7 1.6 .7q1-0 1.6-.6q.6-.6 .6-1.6l-0-1.5q-0-.2-.1-.2l-2 0q-.1 0-.2-0q-.1-.1-.1-.2l0-2.3q0-.2 .1-.2q.1-.1 .2-.1l5.3-0q.1-0 .2 .1q.1 .1 .1 .2l-0 3.9q-0 2.5-1.6 4q-1.5 1.5-4.1 1.5q-1.7 0-3-.7q-1.3-.7-2-1.9q-.8-1.2-.8-2.9zm22.7 5l-.5-2.4q-.1-.1-.2-.1l-4.6-0q-.1-0-.2 .1l-.5 2.5q-.1 .2-.4 .2l-3 0q-.3 0-.2-.3l4.5-16.9q0-.3 .3-.3l3.6 0q.3 0 .4 .2l4.5 17l0 .1q0 .2-.3 .2l-3 0q-.3 0-.4-.2zm-4.7-5.2l3.3-0q.1-0 .1-.1q.1-0 .1-.1l-1.8-7.2q0-.1-0-.1q-.1-0-.1 .1l-1.7 7.2q-0 .1 0 .1q.1 .1 .1 .1zm9.6 5.2l-0-2.6q-0-.2 .1-.4l6.7-11q.1-.2-.1-.2l-6.4 0q-.1 0-.2-.1q-.1-.1-.1-.2l-0-2.4q-0-.1 .1-.2q.1-.1 .2-.1l10.1 0q.1 0 .2 .1q.1 .1 .1 .2l-0 2.6q-0 .2-.1 .4l-6.7 11q-.1 .2 .1 .2l6.4-0q.1-0 .2 .1q.1 0 .1 .2l-0 2.4q-0 .1-.1 .2q-.1 .1-.2 .1l-10.1 0q-.1 0-.2-.1q-.1-.1-.1-.2z';
const LABEL_DCVG = 'm-25.9-.3l-0-16.9q-0-.1 .1-.2q.1-.1 .2-.1l5.4 0q1.6 0 2.9 .6q1.3 .6 2 1.8q.7 1.1 .7 2.7l0 7.3q0 1.5-.7 2.7q-.7 1.1-2 1.8q-1.2 .6-2.9 .6l-5.4 0q-.1 0-.2-.1q-.1-.1-.1-.2zm3.6-2.7l2.1-.1q.9 0 1.5-.6q.6-.7 .6-1.8l0-6.5q0-1.2-.6-1.8q-.6-.7-1.5-.7l-2.1 0q-.1 0-.1 .1l0 11.2q0 .2 .1 .2zm9.8-2.3l-0-7q-0-1.6 .7-2.8q.7-1.3 2-1.9q1.3-.7 3-.7q1.7 0 3 .7q1.3 .6 2 1.8q.7 1.2 .7 2.8l0 .2q0 .1-.1 .2q-.1 .1-.2 .1l-2.9 .1q-.3 0-.3-.3l-0-.3q-0-1-.6-1.7q-.6-.6-1.6-.6q-1 0-1.6 .6q-.6 .7-.6 1.7l0 7.3q0 1 .6 1.7q.6 .6 1.6 .6q1-0 1.6-.6q.6-.6 .6-1.7l-0-.3q-0-.3 .3-.3l2.9 .1q.1 0 .2 .1q.1 .1 .1 .2l0 .1q0 1.6-.7 2.9q-.7 1.2-2 1.8q-1.3 .7-3 .7q-1.7 0-3-.7q-1.3-.7-2-1.9q-.7-1.3-.7-2.9zm17.3 5l-4.3-16.9l-0-.1q-0-.2 .2-.2l3.2 0q.3 0 .4 .3l2.5 11.6q0 .1 .1 .1q0 0 0-.1l2.5-11.6q.1-.3 .3-.3l3.1 0q.4 0 .3 .3l-4.4 16.9q-.1 .3-.3 .3l-3.2 0q-.3 0-.4-.2zm9.9-5l.1-7q-.1-1.6 .7-2.8q.7-1.3 2-1.9q1.3-.7 3-.7q1.7 0 3 .7q1.3 .6 2 1.8q.7 1.2 .7 2.7l0 .5q0 .2-.1 .3q-.1 0-.2 0l-2.9 0q-.1 0-.2-0q-.1-.1-.1-.3l-0-.5q-0-.9-.6-1.6q-.6-.6-1.6-.6q-1 0-1.6 .7q-.6 .6-.6 1.7l-.1 7.1q.1 1.1 .7 1.7q.6 .7 1.7 .7q.9-0 1.5-.6q.6-.6 .6-1.6l0-1.5q0-.2-.1-.2l-2 0q-.1 0-.2-0q-.1-.1-.1-.2l0-2.3q0-.2 .1-.2q.1-.1 .2-.1l5.3-0q.1-0 .2 .1q.1 .1 .1 .2l0 3.9q0 2.5-1.6 4q-1.5 1.5-4.1 1.5q-1.7 0-3-.7q-1.3-.7-2-1.9q-.8-1.2-.8-2.9z';
const LABEL_NM3 = 'm-5.8-9.8l1.6 0q.1 0 .1 0q.1 .1 .1 .2l-0 9.4q-0 .1-.1 .2q-0 0-.1 0l-1.7 0q-.1 0-.2-.1l-2.7-5.7q0-.1-0-.1q-0 0-0 .1l-0 5.6q-0 .1-.1 .2q-0 0-.1 0l-1.6 0q-.1 0-.1-0q-.1-.1-.1-.2l0-9.4q0-.1 .1-.2q0 0 .1 0l1.7 0q.1 0 .2 .1l2.6 5.7q.1 .1 .1 .1q0-0 0-.1l0-5.6q0-.1 .1-.2q0 0 .1 0zm12.5 5l0 4.6q0 .1-0 .2q-.1 0-.1 0l-1.7 0q-0 0-.1-0q-0-.1-0-.2l-0-4.3q-0-.5-.3-.8q-.2-.3-.6-.3q-.4-0-.6 .3q-.3 .3-.3 .7l0 4.4q0 .1-0 .2q-.1 0-.1 0l-1.7 0q-0 0-.1-0q-0-.1-0-.2l-0-4.3q-0-.5-.3-.8q-.2-.3-.6-.3q-.4-0-.6 .3q-.3 .3-.3 .7l0 4.4q0 .1-0 .2q-.1 0-.2 0l-1.6 0q-0 0-.1-0q-0-.1-0-.2l-0-6.8q-0-.1 0-.1q.1-.1 .1-.1l1.6 0q.1 0 .2 .1q0 0 0 .1l0 .3q0 .1 0 .1q.1 0 .1-0q.3-.4 .7-.5q.4-.2 .8-.2q.7-0 1.1 .3q.5 .2 .7 .7q0 0 .1 0q-0 0 0-0q.3-.5 .8-.8q.5-.2 1-.2q1-0 1.6 .6q.5 .7 .5 1.9zm4.6-2.9q-0 .4-.1 .7q-.2 .6-.6 .9q-.5 .4-1.1 .4q-.7-0-1.2-.4q-.5-.4-.6-1q-0-.2-.1-.5q0-.1 .2-.1l.9-0q.2-0 .2 .1q0 .2 .1 .3q0 .2 .1 .3q.2 .2 .4 .2q.3-0 .4-.4q.1-.2 .1-.6q0-.4-.1-.7q-.1-.3-.4-.3q-.2 0-.3 .1q-.1 0-.1 0q-.1 0-.2-0l-.4-.5q-.1-.1-.1-.2q0-0 .1-.1l1.1-1q0-.1 0-.1q0-0-0-0l-1.7-0q-0-0-.1-.1q-0-0-0-.1l-0-.7q-0-.1 0-.1q.1-.1 .1-.1l3.1 0q.1 0 .2 .1q0 0 0 .1l0 .8q0 .1-.1 .2l-.9 .9q0 .1 .1 .1q.6 .1 .8 .9q.2 .4 .2 .9z';
const wheel = (seq) => `<path class="lg-n" style="--n:${-(seq.length - 1) * 34}px" d="${seq.map((d, i) => `M0 ${i * 34}${DIGITS[d]}`).join('')}"/>`;
const COUNT = [[0], [0], [1], [4, 5], [7, 8, 9, 0, 1, 2], [3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]];
// la tablette, avec un rapport à l'écran ; centre en (0, 0)
const tablet = () => `<g class="lg-tab"><rect x="-22" y="-29" width="44" height="58" rx="5" fill="#0f2540" stroke="#fff" stroke-width="2.5"/><rect x="-17" y="-24" width="34" height="48" rx="1.5" fill="#fff"/><rect x="-17" y="-24" width="34" height="9" rx="1.5" fill="#f0a500"/>
      <path d="M-12-9H12M-12-3H4" fill="none" stroke="#9db2cd" stroke-width="3"/><path class="lg-tick" d="M-7 8L-1 14L11 0" pathLength="1" fill="none" stroke="#1c8a55" stroke-width="5"/></g>`;
// le technicien, de face, pieds en (0, 0) ; chaque bras est tracé deux fois : un contour bleu, puis le blanc
const arm = (side, color, w) => `<g transform="scale(${side} 1)">${at(26, -178, `<g class="lg-bras${side > 0 ? 2 : ''}" stroke="${color}" stroke-width="${w}"><path d="M0 0V42"/>${at(0, 42, `<path class="lg-avant${side > 0 ? 2 : ''}" d="M0 0V42"/>`)}</g>`)}</g>`;
// gilet haute visibilité : bandes grises, et un reflet (.lg-sheen) qui les traverse
const BANDS = 'M-12-190H-19V-148H-12ZM12-190H19V-148H12ZM-34-148H34V-138H-34ZM-34-124H34V-114H-34Z';
const vest = () => `<path d="M-20-188C-30-188-34-182-33.5-172L-29-101H29L33.5-172C34-182 30-188 20-188H11L0-164L-11-188Z" fill="#f2621b"/>
      <g clip-path="url(#lg-vest)"><path d="${BANDS}" fill="#c2ccd8"/><g clip-path="url(#lg-bands)"><path class="lg-sheen" d="M-12-195H10L-6-95H-28Z" fill="#fff"/></g></g><path d="M0-164V-101" stroke="#b8430c" stroke-width="2"/>`;
const tech = () => `${tablet()}<path d="M-20-188H20C30-188 34-182 33-172L27-98L25-12H6L2-80H-2L-6-12H-25L-27-98L-33-172C-34-182-30-188-20-188Z" fill="#fff"/>
      <path d="M-29 0V-7C-29-13-25-15-20-15H-5V0ZM29 0V-7C29-13 25-15 20-15H5V0Z" fill="#fff"/><circle cy="-209" r="18" fill="#fff"/>${vest()}
      <g class="lg-casque">${at(0, -216, '<path d="M-29 1H29M-22 0C-23-34 23-34 22 0Z" fill="none" stroke="#2d60a2" stroke-width="12"/><path d="M-22 0C-23-34 23-34 22 0Z" fill="#f0a500"/><path d="M-5-3V-25M5-3V-25" fill="none" stroke="#c78600" stroke-width="2.5"/><rect x="-29" y="-3" width="58" height="7" rx="3.5" fill="#f0a500"/>')}</g>
      <g fill="none">${[1, -1].map((s) => arm(s, '#2d60a2', 21)).join('')}${[1, -1].map((s) => arm(s, '#fff', 14)).join('')}</g>`;
const poste = () => `<g class="lg-p" stroke-linejoin="round" stroke-linecap="round">
  ${at(X0, 0, `
    ${pop(0, `<path d="M-1400 150H420M-345 150V-154M300 150V-175M-362-154L318-176M226-138H282M226-126H282M226-114H282M-195 56V150M232 56V150" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="4"/>
      <rect x="-314" y="-138" width="138" height="36" rx="3" fill="#f0a500"/><path d="M-245-112${LABEL_POSTE}" fill="#0f2540"/>`)}
    ${pop(0.02, at(-436, 150, tech()))}
    <g class="lg-pipe"><rect x="${RISER - 9.1}" y="152" width="18.2" height="1000" fill="#fff" opacity=".26"/>
      <path class="lg-tail" d="M${12 - X0} 45.2H${RISER + 27}Q${RISER} 45.2 ${RISER} 72V150" pathLength="1" fill="none" stroke="#fff" stroke-width="18.2" stroke-linecap="butt"/></g>
    <g class="lg-gas" fill="#f0a500"><path class="lg-g1" d="M${RISER} 150V72Q${RISER} 45.2 ${RISER + 27} 45.2H${VALVE}" pathLength="1" fill="none" stroke="#f0a500" stroke-width="8.4" stroke-linecap="butt"/>
      ${at(VALVE, 41, `<rect class="lg-g2" width="${10 - X0 - VALVE}" height="8.4"/>`)}</g>
    <path class="lg-flow" d="M${RISER} 150V72Q${RISER} 45.2 ${RISER + 27} 45.2H${10 - X0}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="butt" stroke-dasharray="14 42"/>
    ${pop(0.12, at(VALVE, 0, `<path d="M0 45V-4" stroke="#fff" stroke-width="8"/><path d="M-36 14L36 76V14L-36 76Z" fill="#fff" stroke="#fff" stroke-width="4"/><circle cy="45" r="11" fill="#fff"/>
      ${at(0, -6, '<path class="lg-lever" d="M0 0V-54" stroke="#f0a500" stroke-width="12"/><circle r="9" fill="#fff"/>')}`))}
    ${pop(0.2, at(-160, 0, `<path d="M0 38V-10" stroke="#fff" stroke-width="7"/>${at(0, -32, '<circle r="25" fill="#fff"/><path d="M-13 11A17 17 0 1 1 13 11" fill="none" stroke="#2d60a2" stroke-width="3"/><path class="lg-needle" d="M0 4V-15" stroke="#b42318" stroke-width="4"/>')}`))}
    ${pop(0.26, at(-72, 0, `<g fill="#2d60a2" stroke="#fff" stroke-width="5"><rect x="-9" y="0" width="18" height="24"/><rect x="-32" y="17" width="64" height="56" rx="8"/><rect x="-14" y="-86" width="28" height="46" rx="5"/><path d="M-60 2V-6C-60-32-30-42 0-42S60-32 60-6V2Z"/></g>
      <path d="M-66 2H66" stroke="#fff" stroke-width="9"/><path d="M-6-76L6-69L-6-62L6-55" fill="none" stroke="#fff" stroke-width="3"/><path d="M-15 45H14M4 35L14 45L4 55" fill="none" stroke="#fff" stroke-width="5"/>`))}
    ${pop(0.34, at(115, 45.2, `<g fill="#fff"><rect x="-83" y="-24" width="20" height="48" rx="2"/><rect x="63" y="-24" width="20" height="48" rx="2"/></g>
      <rect x="-68" y="-70" width="136" height="140" rx="16" fill="#2d60a2" stroke="#fff" stroke-width="5"/>
      <path class="lg-room" d="M-38-23A38 38 0 0 1 38-23V23A38 38 0 0 1-38 23Z" fill="#1f4677" stroke="#fff" stroke-width="3"/>
      <g fill="#fff">${at(0, -23, `<path class="lg-r1" d="${LOBES}"/>`)}${at(0, 23, `<path class="lg-r2" d="${LOBES}"/>`)}
        <circle cx="-54" cy="-56" r="4"/><circle cx="54" cy="-56" r="4"/><circle cx="-54" cy="56" r="4"/><circle cx="54" cy="56" r="4"/></g>`))}
    ${pop(0.42, `<path d="M115-64V-27M200-104H232V38" fill="none" stroke="#fff" stroke-width="5"/><rect x="30" y="-150" width="170" height="90" rx="8" fill="#fff"/>
      <rect x="40" y="-140" width="150" height="42" rx="3" fill="#0f2540"/><path d="M115-70${LABEL_DCVG}" fill="#2d60a2"/>
      <path d="M173-111${LABEL_NM3}" fill="#fff"/>
      <g clip-path="url(#lg-disp)" fill="#ffd36b" fill-rule="nonzero">${COUNT.map((seq, i) => at(53 + i * 17 + (i === 5 ? 5 : 0), -108, wheel(seq))).join('')}</g><circle cx="129" cy="-109" r="2.4" fill="#ffd36b"/>`)}`)}
</g>`;

export const logoSvg = () => `<svg viewBox="0 0 728 280" role="img" aria-label="Dresser Utility Solutions">
  <defs><clipPath id="lg-wipe"><rect class="lg-w" width="728" height="210"/></clipPath><clipPath id="lg-wipe2"><rect class="lg-w" x="727" width="130" height="210"/></clipPath><clipPath id="lg-bands"><path d="${BANDS}"/></clipPath><clipPath id="lg-vest"><path d="M-33.5-172C-34-182-30-188-20-188H20C30-188 34-182 33.5-172L29-101H-29Z"/></clipPath><clipPath id="lg-disp"><rect x="40" y="-138" width="118" height="38"/></clipPath></defs>
  <g fill="#2d60a2" fill-rule="evenodd">${UTILITY.map(path('lg-u', 1.45, 0.022)).join('')}<rect class="lg-s" x="10" y="10" width="708" height="190"/></g>
  <g class="lg-z" fill="#fff" fill-rule="evenodd">${poste()}<g class="lg-m"><g clip-path="url(#lg-wipe2)" class="lg-hot"><path d="${ARC}" fill="#f0a500"/></g><g clip-path="url(#lg-wipe)"><path d="${ARC}"/></g></g>${LETTERS.map(path('lg-l', 0.1, 0.05)).join('')}</g>
  <g class="lg-r" fill="none" stroke="#fff" stroke-width="1.5"><circle cx="621" cy="178" r="8.4"/><path d="M618 183V173.4h3.6a2.5 2.5 0 0 1 0 5H618M621.6 178.4l3 4.6"/></g>
</svg>`;

const DURATION = 6350; // à multiplier par --v, la vitesse réglée dans app.css
const FLIGHT = 5300; // le logo quitte le centre de l'écran (même échelle)
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const speed = (root) => parseFloat(getComputedStyle(root).getPropertyValue('--v')) || 1;
// onglet ouvert en arrière-plan : on attend qu'il soit affiché
const whenVisible = (fn) => { if (document.hidden) document.addEventListener('visibilitychange', () => whenVisible(fn), { once: true }); else fn(); };
let launched = false; // jouée une fois par ouverture de l'application, pas en se déconnectant

function run(root, done) {
  root.classList.remove('intro');
  void root.offsetWidth; // redémarre l'animation si on la rejoue
  root.classList.add('intro');
  const skip = root.querySelector('.intro-skip');
  let timer = 0;
  const end = () => {
    clearTimeout(timer);
    root.classList.remove('intro');
    skip?.removeEventListener('click', end);
    document.removeEventListener('keydown', end, true);
    done?.();
  };
  timer = setTimeout(end, DURATION * speed(root));
  skip?.addEventListener('click', end);
  document.addEventListener('keydown', end, true); // toute frappe passe l'animation, sans perdre la touche
}

// root : page de connexion (.auth) ; logo : bouton contenant le logo à sa place définitive
function playIntro(root, logo, { force = false } = {}) {
  if (calm() || (!force && launched)) return;
  launched = true;
  whenVisible(() => {
    if (!root.isConnected) return;
    root.classList.remove('intro');
    const r = logo.getBoundingClientRect(), b = root.getBoundingClientRect();
    if (!r.width) return;
    // départ : logo agrandi au centre de l'écran, d'où il rejoint sa place
    const vw = innerWidth, vh = innerHeight - Math.max(0, b.top);
    const k = Math.min(vw < 700 ? (vw * 0.84) / r.width : Math.min(820, vw * 0.56) / r.width, 3);
    root.style.setProperty('--ix', `${(vw / 2 - (r.left + r.width / 2)).toFixed(1)}px`);
    root.style.setProperty('--iy', `${(Math.max(0, b.top) + vh / 2 - (r.top + r.height / 2)).toFixed(1)}px`);
    root.style.setProperty('--ik', k.toFixed(3));
    run(root);
  });
}

// Déjà connecté : l'animation couvre l'application, puis le logo rejoint la barre du haut.
// Renvoie la fonction qui la lance, à appeler une fois la page prête dessous (null : rien à jouer).
// Page mise en veille par le navigateur puis rouverte (retour de Waze, de l'appareil photo) : on reprend sans animation.
export function prepareLaunch() {
  if (launched || calm() || document.wasDiscarded) return null;
  launched = true;
  const root = document.createElement('div');
  root.className = 'auth launch';
  root.innerHTML = `<div class="intro-veil" aria-hidden="true"></div><div class="auth-mark"><span>${logoSvg()}</span></div>${introSkip}`;
  document.body.append(root);
  document.body.classList.add('launching');
  root.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  const mark = root.querySelector('.auth-mark');
  const aim = () => {
    const r = document.querySelector('.brand-logo')?.getBoundingClientRect(), b = root.getBoundingClientRect();
    if (!r?.width) return;
    root.style.setProperty('--ix', `${(r.left + r.width / 2 - b.left - b.width / 2).toFixed(1)}px`);
    root.style.setProperty('--iy', `${(r.top + r.height / 2 - b.top - b.height / 2).toFixed(1)}px`);
    root.style.setProperty('--ik', (r.width / mark.offsetWidth).toFixed(4));
  };
  return () => whenVisible(() => {
    aim();
    const again = setTimeout(aim, FLIGHT * speed(root) - 60); // un bandeau a pu décaler la barre entre-temps
    addEventListener('resize', aim);
    run(root, () => {
      clearTimeout(again);
      removeEventListener('resize', aim);
      document.body.classList.remove('launching');
      root.remove();
    });
  });
}

// moitié gauche des pages de connexion et d'installation : logo animé et présentation
export const authArt = () => `<div class="intro-veil" aria-hidden="true"></div>
    <section class="auth-art">
      <div class="auth-art-inner">
        <button type="button" class="auth-mark" id="auth-mark" title="Revoir l'animation" aria-label="Dresser Utility Solutions : revoir l'animation du logo"><span>${logoSvg()}</span></button>
        <div class="auth-pitch">
          <h1>Rapports de vérification DCVG</h1>
          <p>Vérifications des dispositifs de conversion de volume de gaz : saisie terrain, calcul d'incertitude, rapports, constats et historique des appareils.</p>
          <ul>
            <li>Calculs identiques au logiciel VP VPE DCVG</li>
            <li>Rapports & constats prêts à imprimer</li>
            <li>Export Excel conforme au classeur d'origine</li>
          </ul>
        </div>
      </div>
    </section>`;
export const introSkip = '<button type="button" class="intro-skip">Passer</button>';
export function startIntro(app) {
  const root = app.querySelector('.auth'), mark = app.querySelector('#auth-mark');
  playIntro(root, mark);
  mark.onclick = () => playIntro(root, mark, { force: true });
}
