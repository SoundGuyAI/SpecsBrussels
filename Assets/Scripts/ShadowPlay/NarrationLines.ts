/**
 * Approved English narration lines for Shadow Play (prologue + Bridge).
 * Durations come from the line WAVs in Assets/ShadowPlayNarration/.
 */
export interface NarrationLine {
  id: string
  text: string
  durationMs: number
}

export const PROLOGUE_LINES: NarrationLine[] = [
  {id: "prologue-01", text: "My mother used to leave a lamp in the window.", durationMs: 3680},
  {id: "prologue-02", text: "On foggy nights I could see it from halfway down the lane.", durationMs: 5590},
  {id: "prologue-03", text: "One afternoon I went to the fair and she said, 'Don't wait for the rain.'", durationMs: 6490},
  {id: "prologue-04", text: "Of course I did.", durationMs: 2060},
  {id: "prologue-05", text: "By the time I turned for home, the lamps were out and the sea was over the road.", durationMs: 7280},
  {id: "prologue-06", text: "That was the day I found out a shadow could do more than follow me.", durationMs: 5390},
  {id: "prologue-07", text: "Will you lend me your hands?", durationMs: 3150},
  {id: "prologue-08", text: "I'll show you the way I went.", durationMs: 2200}
]

export const BRIDGE_LINES: NarrationLine[] = [
  {id: "bridge-01", text: "The sea had washed the road away.", durationMs: 3240},
  {id: "bridge-02", text: "The driver couldn't wait all day.", durationMs: 2580},
  {id: "bridge-03", text: "I heard him count. He'd have to go.", durationMs: 3250},
  {id: "bridge-04", text: "The tide was rising down below.", durationMs: 3830},
  {id: "bridge-05", text: "Join both your shadows end to end,", durationMs: 3950},
  {id: "bridge-06", text: "And let the lorry cross, my friend.", durationMs: 2870}
]
