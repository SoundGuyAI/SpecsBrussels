## Inspiration

What if your shadow could hold something up? The Brussels hackathon's Magritte-inspired theme gave us a way to make that question playable: *Ceci n'est pas une ombre.* This is not a shadow, at least not the kind you expect.

## What it does

**Shadow Play: The Long Way Home** is a hand-shadow puzzle Lens for Snap SPECS. A storm has washed out the road home. Place a little paper theater on a real surface and hold your hands in the light of a virtual lamp. In the Bridge puzzle, bring both shadows together to make a road for a moving lorry. Hold the bridge steady and the lorry can cross. Leave a gap and it falls into the sea. A pop-up storybook frames the puzzles as pages in the journey home.

## How we built it

We built the Lens in Lens Studio with TypeScript. SPECS hand tracking gives us the shape and position of each hand. We project the tracked joints from the virtual lamp onto the play surface and use the projected hand shape for collision. Move a hand toward the lamp and its shadow grows. Both hands are free to play, and the puzzle sits in the room instead of behind a screen.

## What we learned

The glasses add light; they can't darken a real table. So we draw a warm pool of light and leave the light out where the hands cast a shadow. That gives us the look of a shadow on the surface. Giving that same shape collision is what lets it do something a real shadow never could: carry a lorry.

## What's next

We want to build more storybook puzzles around different things a solid shadow can do, and tune how they feel on the glasses.
