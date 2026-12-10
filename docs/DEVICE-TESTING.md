# Device testing checklist (feel unproven in Preview)

The team shares one SPECS pair, so batch these items into each device session.

## M1: window and shadows
- [ ] The window appears in view at start. Pinch-drag works. It snaps flat to a real table and to a wall.
- [ ] Both hands are tracked while held over the board (not lost near the table surface).
- [ ] The shadow follows the hands with acceptable latency and jitter.
- [ ] Head movement shifts the shadows (lamp follow). Does it feel good or annoying? Tune smoothing
      and the lamp offset.
- [ ] The shadow cut-out and glowing rim read clearly in a bright room and a dim room.
- [ ] Frame rate and thermals stay stable with both hands casting.

## M2: Bridge
- [ ] Two hands can comfortably make a bridge across the gap, and hold it for about 5 s.
- [ ] The lorry doesn't jitter or tunnel through the hand colliders.
- [ ] Grabbing and carrying the lorry works with real pinches.

## Demo footage (before Fri 13:00)
- [ ] Record: placement → shadows → Bridge success → a fail plus Retry.
