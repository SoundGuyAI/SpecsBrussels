# Shadow Play: The Long Way Home

Devpost submission draft for **SPECS Hack: Brussels '26**. Copy the fields individually. The About text is also available in [about.md](about.md).

## Project overview

**Project name:** Shadow Play: The Long Way Home

**Tagline:** Turn your hand shadows into a bridge in a pop-up storybook on Snap SPECS.

**Gallery thumbnail:** Add a 3:2 JPG or PNG, ideally a frame showing both hand shadows and the lorry. Label concept art as concept art if you use it.

## Project details

**Built with:** Snap SPECS, Lens Studio, TypeScript, SPECS Interaction Kit, CLAD, LEAF

**Source code:** [SoundGuyAI/SpecsBrussels](https://github.com/SoundGuyAI/SpecsBrussels). Use the tested branch or commit for judging. Open `Base Template.esproj` in Lens Studio, then send the Lens to connected SPECS. See [device testing](../docs/DEVICE-TESTING.md).

**Gameplay demo:** Add the judge-viewable video link after filming the Lens on SPECS. Show board placement, both hands casting shadows, the lorry crossing, then a fall and Retry if time permits. Follow the event form's host and length rules. Keep the narrated concept film separate and label it as concept art, not gameplay.

**Try it out:** Add the Lens link or other judging access if requested by the event form.

### About the project

#### Inspiration

What if your shadow could hold something up? The Brussels hackathon's Magritte-inspired theme gave us a way to make that question playable: *Ceci n'est pas une ombre.* This is not a shadow, at least not the kind you expect.

#### What it does

**Shadow Play: The Long Way Home** is a hand-shadow puzzle Lens for Snap SPECS. A storm has washed out the road home. Place a little paper theater on a real surface and hold your hands in the light of a virtual lamp. In the Bridge puzzle, bring both shadows together to make a road for a moving lorry. Hold the bridge steady and the lorry can cross. Leave a gap and it falls into the sea. A pop-up storybook frames the puzzles as pages in the journey home.

#### How we built it

We built the Lens in Lens Studio with TypeScript. SPECS hand tracking gives us the shape and position of each hand. We project the tracked joints from the virtual lamp onto the play surface and use the projected hand shape for collision. Move a hand toward the lamp and its shadow grows. Both hands are free to play, and the puzzle sits in the room instead of behind a screen.

#### What we learned

The glasses add light; they can't darken a real table. So we draw a warm pool of light and leave the light out where the hands cast a shadow. That gives us the look of a shadow on the surface. Giving that same shape collision is what lets it do something a real shadow never could: carry a lorry.

#### What's next

We want to build more storybook puzzles around different things a solid shadow can do, and tune how they feel on the glasses.

## Before submitting

- Add the team roster and final credits. Confirm any third-party asset, template, or AI-use disclosure requested by the form against the exact judging build.
- Confirm the final Lens build on SPECS. Point judges at that exact build. Only describe the narration, sound, and levels that are actually part of it.
- Add the gameplay demo link and thumbnail. Check that judges can open the video and repository without requesting access.
- Complete the event-specific questions in the actual Brussels entry form. **Hands-On** is the clearest fit if it asks for one category.
- [Snap's Brussels agenda](https://devevents.specs.com/specshackbrussels26) lists the submission cutoff as **Friday, 11 December at 13:00 Brussels time**. The stage presentation uses slides or video, and hands-on judging uses the Lens on SPECS.
