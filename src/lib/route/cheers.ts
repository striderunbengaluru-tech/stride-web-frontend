/**
 * Words of encouragement, said and shown once each at these shares of the
 * run. One line is picked at random each time, so two runners side by side,
 * or the same runner next week, rarely hear the same one.
 */
export const CHEERS = [
  { at: 0.25, ducky: 3, lines: [
    'Nicely warmed up. Settle in.',
    'Good start. Keep it easy and smooth.',
    'Find your breath, then find your pace.',
    'You showed up. That was the hard part.',
    'Loose hands, light feet.',
    'Easy now. The run comes to you.',
    'A quarter down. Enjoy the morning.',
    'Smooth is fast. Stay smooth.',
  ] },
  { at: 0.5, ducky: 1, lines: [
    'Strong and steady.',
    'You have found your rhythm, keep it.',
    'Relax your shoulders and keep rolling.',
    'Halfway. Everything from here is a countdown.',
    'Look how far you have come already.',
    'Same effort, same smile.',
    'You are doing what most people only plan to do.',
    'Run tall. You look good out here.',
    'Halfway, and you are still moving. Love that.',
    'One foot, then the other. That is all it takes.',
  ] },
  { at: 0.75, ducky: 2, lines: [
    'The hard part is behind you.',
    'This is where runners are made.',
    'One step at a time, you have got this.',
    'Your legs know what to do. Trust them.',
    'Tired is fine. Tired means it is working.',
    'Stay with it. This is the part you will be proud of.',
    'Pick someone ahead and reel them in.',
    'You have done harder things than this.',
    'Three quarters done. Hold your form.',
    'Breathe out the doubt. Keep going.',
  ] },
  { at: 0.9, ducky: 4, lines: [
    'Almost there. Finish proud.',
    'Nearly home. Empty the tank.',
    'The finish is close. Head up, big smile.',
    'Last stretch. Leave nothing behind.',
    'You can see it from here. Go and get it.',
    'Strong finish. Make it count.',
    'This is your victory lap. Enjoy it.',
    'A few more minutes of brave.',
    'Kick for home. You have earned this.',
    'Finish like the runner you are.',
  ] },
] as const

/** Said when a lap is done and more remain. */
export const LAP_LINES = [
  'Same again, you know the way now.',
  'That one is in the bank.',
  'Nice lap. Keep the rhythm.',
  'You know every turn now. Go again.',
  'Clean lap. Stay relaxed.',
] as const

export function pickLine(lines: readonly string[]): string {
  return lines[Math.floor(Math.random() * lines.length)]
}
