# Buzzer Beater

**A basketball browser game where you have 10 seconds left and skill and chance decide your shot.**

- **Live site:** [PASTE YOUR GITHUB PAGES LINK HERE]
- **Repository:** [PASTE YOUR REPOSITORY LINK HERE]
- **Student:** [Your Name], ATCM 2335, Fall 2026, Final Interactive Web Project

## Project description

Buzzer Beater puts you inside the last ten seconds of a game. You set the angle and power of a shot with two sliders, then press Shoot before the clock runs out. The code simulates the ball's flight, but it first adds a small random wobble to your angle and power. The wobble grows as the clock runs down, so the same settings that go in at 9 seconds can miss at 1 second. After each shot, the game tells you how much wobble it applied, and a Pressure Log plots every timed shot so you can see how the clock changed your accuracy.

## Concept and intended audience

The game treats the "clutch shot" as a system rather than a pure skill test. You control some variables (angle, power, when to shoot), and the program controls others (the wobble). The outcome lives in between, and the game makes that hidden rule visible instead of blaming the player for a miss.

It is made for sports fans and for anyone who wants a quick, replayable game in their spare time. It belongs in a browser because it depends on things a poster or static page cannot do: a live clock, chance, and instant response to input, all from a link with nothing to install.

## The three primary interactions

1. **Aim (angle and power sliders).** The user drags the sliders (or uses the arrow keys). The code redraws a dashed aim arrow whose direction follows the angle and whose length follows the power. This lets the player see their choice before committing, so the game rewards planning, and the clock is what makes planning costly.
2. **Shoot under pressure (clock, Shoot button, Space bar).** The user starts the clock and shoots before it reaches zero. The code measures how much time is left, scales the random wobble to it, simulates the shot with gravity, and animates the ball with a spin and crowd commentary. The wobble is the core of the project: waiting longer gives more time to aim but a less reliable shot, which creates the feeling of pressure.
3. **Pressure Log (chart, tally, table, clear).** Every timed shot is saved on the player's device and plotted by seconds left (horizontal) against how far the ball was from the rim (vertical). Makes are filled dots and misses are crosses. The code also keeps a makes / attempts tally and splits it into shots with more than 5 seconds left and 5 seconds or less. As more shots are logged, the scatter widens toward the right of the chart, which shows the effect of the wobble rule. The player can read it as a table or clear it.

Also included: a practice mode with no clock (shots are not logged), and sound effects with an on/off toggle.

## Technologies and tools

- HTML, CSS, and JavaScript, with no libraries or frameworks.
- Canvas 2D for the court, ball, and animation, with `requestAnimationFrame`.
- Inline SVG for the Pressure Log chart.
- Web Audio API for sound effects (generated in code, so there are no audio files).
- `localStorage` for the shot log and the sound setting.
- VS Code, Git, GitHub, and GitHub Pages.

## Responsive design approach

The responsive base comes from the code my instructor shared with the class. Specific decisions:

- **Viewport meta tag** so phones do not show a shrunken desktop page.
- **`.container` with `width: min(100% - 2rem, 1100px)`** for side margins on small screens and a maximum width on large ones.
- **`clamp()` type sizes** for the title and paragraphs, so text scales with the screen.
- **Mobile layout:** one column, large touch targets (buttons are at least 3rem tall, sliders 2.75rem tall), and the Start and Shoot buttons side by side with Reset below. Nothing scrolls horizontally.
- **Tablet (600px and up):** the two sliders sit side by side and the three buttons share one row.
- **Desktop (1024px and up):** the game and the Pressure Log sit side by side.
- **Crisp canvas on any screen:** the canvas drawing buffer is sized to the real pixel width times the device pixel ratio (adapted from the instructor's canvas resize code), then scaled so the game still draws in a fixed 600 by 360 space. This keeps the ball and hoop sharp on phones and the game working at any width.
- **No hover-only interactions.** Every control works with a tap, a click, or the keyboard.
- I limited the instructor's `input { width: 100% }` rule to range sliders so the practice-mode checkbox does not stretch.

## Accessibility considerations

- **Keyboard:** all controls are real HTML buttons, sliders, and a checkbox with labels. The Space bar starts the clock and shoots, and arrow keys adjust a focused slider. Focus outlines are visible.
- **Screen readers:** the result of each shot is announced through a polite live region. The clock is not announced every tenth of a second. The chart has a text description, and a table lists every shot.
- **Not relying on color alone:** makes and misses use different shapes (dots and crosses) and results are written out in text.
- **Reduced motion:** when the system's reduced-motion setting is on, the ball animation is skipped and the clock does not pulse.
- **Contrast** (calculated from the actual colors): orange on black is 7.7:1, white on black is 18.1:1, and muted blue-gray on black is 9.8:1, all above the 4.5:1 minimum.
- **User agency:** the clock only starts when the player presses Start, practice mode removes the time pressure, sound can be turned off, and the game collects no data (the log stays on the player's device).
- **Known limitation:** the ball's flight is only visual, so screen reader users hear the result but not the path of the shot. A future version could describe the shot in words.

## Connection to the course

[EDIT THIS: confirm the exact reading or lab before submitting.] The project connects to **Week 12: Generative Design + Critical Code**. A single rule (the wobble grows as the clock runs down) combined with `Math.random()` gives many different outcomes from the same input, and the game shows its hidden rule after every shot, so the player can "read the system." It also relates to Murray's procedural and participatory affordances from Week 5: the computer follows rules, and the user acts and gets a response. [Add one specific idea from the reading, in your own words, with the author or page.]

## Credits

- **Responsive code starter:** provided by my instructor in a class email (viewport meta tag, base CSS, and canvas resize approach).
- **Visual reference:** Khalpada, Shri, and Rob Moore. "Player Shot Chart." PerThirtySix. https://perthirtysix.com/nba/player-shot-chart. Accessed November 16, 2026. I borrowed the compact "makes / attempts (percentage)" caption and the dark background with orange marks.
- **Inspiration:** a mini arcade basketball game from my childhood (Hall of Games brand). [Add the product page link and date accessed if you want to cite it.]
- **Fonts:** system fonts only (Impact for headings, with Arial Black as a fallback).
- No external libraries, images, or audio files.

## AI Use Note

I used **Claude (Anthropic)** during this project.

- **What it helped with:** brainstorming project directions, writing the first version of the game code (HTML, CSS, and JavaScript), later versions that added the Pressure Log, practice mode, sound, aim arrow, and mobile layout, restyling the colors and the basketball, drafting parts of this README, and giving feedback on my concept statement, visual direction, and technical plan.
- **What Claude tested:** it ran the shot simulation and loaded the page in a headless browser at several screen widths to check for horizontal scrolling and errors.
- **What I did myself:** [EDIT THIS TO BE TRUE: for example, I chose the concept and the game, picked my visual references, chose the colors and font, wrote my concept statement, published the site with GitHub Pages, tested it on my own phone and in an incognito window, and read through the code so I can explain it. Add anything you changed in the code.]

## Run it locally

Open `index.html` in a browser. No build step is needed.

## Files

- `index.html`: page structure
- `style.css`: layout, color, and responsive styles
- `script.js`: game logic, physics, drawing, sound, and the Pressure Log
