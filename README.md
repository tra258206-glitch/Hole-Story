# Hole Story

**Turns the holes in your clothes into pictures that you can sew.**

[**Try it**](https://tra258206-glitch.github.io/Hole-Story/) (phone or computer, nothing to install, works offline after the first visit). No torn clothes at hand? Tear the page: drag across the denim, or borrow one of the four samples. There is also a [short deck](pitch.pdf) (six pages).

![A web page made of denim. The headline is embroidered: This hole wants to be a monster. On the right, a purple monster whose mouth is the hole, and a caterpillar that crawls along a tear. Every stitch is visible.](screenshot.jpg)

## The problem

Your favourite jeans have a hole, and you never learnt to sew. You are not alone: in a [survey of 601 US adults](https://www.levistrauss.com/wp-content/uploads/2026/01/wearlongerrepairsurvey.pdf), Gen Z was the generation least likely to know basic repairs, and more than a third of them would keep clothes longer if they could mend.

There are lovely mending patterns to buy and to download, but each one is a finished drawing. A real hole is not. It is three centimetres wide, a bit crooked, and the daisy covers only half of it.

Hole Story works the other way round. **It starts with the hole and grows a picture around it.** A round hole can become a moon or a snail, a ragged one the mouth of a monster, a long tear a caterpillar, moth holes a swarm of bees. Then it leads the needle, one stitch after the other.

## How to use it

1. **Hole.** Take a photo with a sheet of paper behind the hole. The app finds the hole and bastes a line around it. Tap to correct it, or draw around it with your finger. Measure one line with a ruler, so that everything has its real size.
2. **Picture.** Choose from the pictures that fit, drawn on your own photo. Change the thread colours, mirror it, or swap most of the stitching for a piece of fabric.
3. **Sew.** Print the pattern in real size, or trace it from the screen (a bank card sets the scale). Then follow the stitches: come up at 1, go down at 2. The app tells you how much thread you need, keeps the screen on, and remembers where you stopped.

English and Vietnamese, centimetres and inches. Photos never leave the device: there is no account and no server.

## How it works

There is no picture stored anywhere in this repository. Each of the 18 pictures is a recipe that gets the outline of a hole and returns stitches.

```mermaid
flowchart LR
  A[Photo] --> B["vision.js<br>find the hole"]
  B --> C["geometry.js<br>distance map, middle line,<br>round, long or many?"]
  C --> D["motifs.js<br>grow a picture<br>around the hole"]
  D --> E["stitches.js<br>needle points in<br>sewing order"]
  E --> F["thread.js<br>draw every thread"]
  E --> G["guide.js<br>step by step,<br>paper pattern"]
```

**Finding the hole.** People put the hole in the middle, so the frame of the photo is sound cloth. Colours that never appear in the frame belong to a hole; this also copes with checks and stripes. For the exact edge, and when you tap, the area grows from one point in the order of the colour step it needs, and the app looks for the step size at which the area stays the same for longest. Threads that hang across the hole are closed over.

**Reading its shape.** An exact distance map tells for every half millimetre how far it is from the edge. From it come the class of the hole, the middle line of a tear, and the line at any distance from the edge.

**Growing a picture.** Bodies such as the moon or the whale are made just big enough to cover the hole with 3 mm to spare, and bulge where the hole still sticks out. Other recipes keep the hole open and use its own outline: the monster's lips and fur, the bank of the pond and the egg white all follow it. The caterpillar walks along the middle line of the tear. The constellation joins the holes with the shortest possible net. One pattern is made from a name: vowels and consonants decide where the thread goes, as in [hitomezashi](https://arxiv.org/abs/2208.12580), a Japanese way to sew that can be written as a row of zeros and ones.

**Obeying the needle.** The result has to work with a real needle, so these rules are part of the program:

| Rule | Why |
| --- | --- |
| A patch, 12 mm larger than the hole, lies behind it | the needle always finds sound cloth |
| Every piece of the edge is covered or held by a stitch | the hole cannot grow |
| Long lines are split, rows are laid like bricks | long threads catch on things |
| Neighbouring stitches come one after the other | less thread is lost on the back |
| Colours that would vanish on your cloth are swapped | you can see your work |

**Drawing thread.** Nothing on the page is a picture of embroidery. Every stitch is painted by itself: shadow, dark sides, three visible strands, a light top, and dark ends where it dives into the cloth. The denim of the page is woven the same way, and the headline is embroidered from the outlines of the letters, Vietnamese accents included.

Plain JavaScript, HTML and CSS. No libraries, no build step, no network after the first visit.

## Does it work?

`node --test` checks, among other things:

* all pictures that fit on **300 random holes** (blobs, tears, clusters), 3,377 designs in all: no stitch over 12 mm, cloth behind every needle point on the edge, no loose piece of edge;
* the hole finder on made photos with stripes, shade and noise;
* that every word exists in both languages.

The hole finder was also measured on 100 made photos of damaged jeans, T-shirts, jumpers and checked shirts with uneven light, blur, loose threads and six kinds of background. 83 were completely right without any help, with every hole found and nothing else. One tap was enough for 88% of the holes. Checked cloth is the hardest: there, only half of the holes are found without a tap.

## What it cannot do

* The time is an estimate for somebody who has not sewn much (about ten seconds a stitch). Yours will differ.
* A photo taken at an angle gives a skewed picture. Hold the phone straight above the cloth.
* It mends cloth. Leather, lace and seams that came apart need other methods.
* It cannot see how stretchy the cloth is. For a T-shirt or a jumper, take a patch that stretches too.

## Run it yourself

It is a folder of files. The camera button and the offline copy need `https` or `localhost`:

```
git clone https://github.com/tra258206-glitch/Hole-Story.git
cd Hole-Story
python3 -m http.server 8000        # then open http://localhost:8000
node --test                        # needs Node 20 or newer
```

| File | What it does |
| --- | --- |
| `vision.js` | finds the hole in the photo |
| `geometry.js` | outlines, distance map, middle line |
| `motifs.js` | the 18 recipes, and which one suits which hole |
| `stitches.js` | the sewing stitches, thread and time |
| `thread.js`, `denim.js`, `letters.js` | thread, the page that can be torn, embroidered words |
| `app.js`, `guide.js`, `content.js` | the three steps, the sewing guide and paper pattern, all words |
| `cloth.py` | made the four sample photos (`jeans.jpg`, `tee.jpg`, `shirt.jpg`, `jumper.jpg`) |
| `pitch.pdf` | the short deck: problem, idea, how it works |

## Credits and use of AI

Built for Syntax Hacks 2026 (December 2026).

* **AI:** the code, the texts and the video were made with Claude (Anthropic) as a coding assistant. The app itself does not use AI: every picture is calculated on your device, and the same hole always gives the same picture.
* **Font:** [Podkova](https://github.com/cyrealtype/Podkova) by Cyreal, SIL Open Font License. The file here has only the letters that are needed.
* **Methods:** distance map by Felzenszwalb and Huttenlocher; hitomezashi as binary words by [Seaton and Hayes](https://arxiv.org/abs/2208.12580).
* **Numbers:** [Levi Strauss & Co., Wear Longer repair survey, 2025](https://www.levistrauss.com/wp-content/uploads/2026/01/wearlongerrepairsurvey.pdf); [WRAP, Valuing Our Clothes, 2017, in its Sustainable Clothing guide](https://pro.refashion.fr/eco-design/sites/default/files/fichiers/Sustainable%20clothing.pdf).
* The pictures, the sample photos and the cloth on the page are made by the code in this repository.

Code: [MIT License](LICENSE).
