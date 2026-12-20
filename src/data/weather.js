/* Weather presets and transition probabilities */

export const WEATHER = {
  calm: { n: 'Calm', wind: 3.5, swellH: 0.6, swellT: 11, chop: 0.7, foam: 0.5, cloud: 0.12, rain: 0, next: [['fair', 0.75], ['breezy', 0.25]] },
  fair: { n: 'Fair', wind: 7, swellH: 0.9, swellT: 12, chop: 0.9, foam: 0.8, cloud: 0.3, rain: 0, next: [['calm', 0.3], ['breezy', 0.5], ['squall', 0.2]] },
  breezy: { n: 'Fresh breeze', wind: 10.5, swellH: 1.2, swellT: 12, chop: 1.0, foam: 1.0, cloud: 0.45, rain: 0, next: [['fair', 0.45], ['squall', 0.35], ['storm', 0.2]] },
  squall: { n: 'Rain squall', wind: 13, swellH: 1.4, swellT: 12, chop: 1.1, foam: 1.2, cloud: 0.9, rain: 0.7, next: [['breezy', 0.5], ['fair', 0.3], ['storm', 0.2]] },
  storm: { n: 'Storm', wind: 21, swellH: 2.4, swellT: 13, chop: 1.25, foam: 1.6, cloud: 1.0, rain: 1.0, next: [['squall', 0.6], ['breezy', 0.4]] }
};
