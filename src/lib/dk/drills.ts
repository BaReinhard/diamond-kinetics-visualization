import { SwingRecord } from './csv-export';
import { computeMetricRange } from './stats';

export interface DrillRecommendation {
  id: string;
  focusArea: string;
  observed: string;
  target: string;
  whyItMatters: string;
  drills: string[];
}

export function recommendDrills(swings: SwingRecord[]): DrillRecommendation[] {
  if (swings.length === 0) return [];

  const attack = computeMetricRange(swings.map((s) => s.attackAngle));
  const handCast = computeMetricRange(swings.map((s) => s.handCast));
  const trigger = computeMetricRange(swings.map((s) => s.triggerToImpact));
  const barrel = computeMetricRange(swings.map((s) => s.maximumBarrelSpeed));
  const zoneDist = computeMetricRange(swings.map((s) => s.distanceInTheZone));

  const recs: DrillRecommendation[] = [];

  if (attack.avg !== null && attack.avg < 2) {
    recs.push({
      id: 'attack-angle-low',
      focusArea: 'Flatten / Match Pitch Plane (Attack Angle)',
      observed: `${attack.avg.toFixed(1)}° avg`,
      target: '+6° to +16°',
      whyItMatters:
        'A downward attack angle reduces line-drive margin and increases ground-ball/pop-up risk.',
      drills: [
        'High-Tee Plane Drill: Set tee belt-to-chest high and drive line drives back up the middle.',
        'Opposite-Field Line-Drive Tee: Focus on keeping the barrel behind the ball through contact.',
        'Lead-Arm Connection Drill: Half-swings focusing on matching the slight upward angle of the pitch.',
      ],
    });
  } else if (attack.avg !== null && attack.avg > 22) {
    recs.push({
      id: 'attack-angle-high',
      focusArea: 'Control Steep Uppercut (Attack Angle)',
      observed: `${attack.avg.toFixed(1)}° avg`,
      target: '+6° to +18°',
      whyItMatters:
        'Excessive upward angle can cause swings under high fastballs and inconsistent contact.',
      drills: [
        'Top-of-Zone Tee Drill: Hit pitches at the letters with flat, hard line drives.',
        'Short-to-Ball Top-Hand Drill: Keep hands above the barrel through the launch slot.',
      ],
    });
  }

  if (handCast.avg !== null && handCast.avg > 5) {
    recs.push({
      id: 'hand-cast',
      focusArea: 'Tighten Hand Path (Reduce Hand Cast)',
      observed: `${handCast.avg.toFixed(1)} in avg`,
      target: '≤ 4.0 in',
      whyItMatters:
        'Casting hands away from the body lengthens the swing and makes inside velocity harder to catch up to.',
      drills: [
        'Fence / Wall Swing Drill: Stand one bat-length from a net/wall to train hands staying inside.',
        'Towel-Under-Arm Connection Drill: Keep a towel tucked under the lead/back armpit through launch.',
        'Inside-Pitch Tee: Practice turning tightly on inner-third pitches.',
      ],
    });
  }

  if (trigger.avg !== null && trigger.avg > 175) {
    recs.push({
      id: 'trigger-to-impact',
      focusArea: 'Quicker Time to Contact (Trigger to Impact)',
      observed: `${trigger.avg.toFixed(0)} ms avg`,
      target: '135 – 165 ms',
      whyItMatters:
        'Faster trigger-to-impact gives you more time to read pitch spin and location before committing.',
      drills: [
        'Two-Ball Quick-Hands Toss: React late to the called ball color to train explosive launch.',
        'Med-Ball Rotational Slams: 3×8 explosive hip-to-hand rotational throws per side.',
      ],
    });
  }

  if (barrel.avg !== null && barrel.avg < 58) {
    recs.push({
      id: 'barrel-speed',
      focusArea: 'Build Bat Speed & Rotational Power',
      observed: `${barrel.avg.toFixed(1)} mph avg`,
      target: '60+ mph',
      whyItMatters:
        'Higher barrel speed directly raises exit velocity ceiling and carries balls deeper into gaps.',
      drills: [
        'Overload / Underload Speed Swings: Alternate heavy/light bat dry swings for neural speed.',
        'Step-Behind / Walk-Through Tee: Train lower-half momentum transferring into hip rotation.',
        'Rotational Med-Ball Scoop Toss: 3×6 max-intent throws focusing on hip-shoulder separation.',
      ],
    });
  }

  if (zoneDist.avg !== null && zoneDist.avg < 30) {
    recs.push({
      id: 'zone-distance',
      focusArea: 'Stay Through the Zone Longer',
      observed: `${zoneDist.avg.toFixed(1)} in avg`,
      target: '32+ in',
      whyItMatters:
        'More distance in the zone increases timing margin for off-speed and fastball adjustments.',
      drills: [
        'Two-Tee Extension Drill: Place a second ball 6–8 inches in front to feel full extension through contact.',
        'Deep-to-Front Contact Progression: Alternate hitting deep middle-away and out-front pull.',
      ],
    });
  }

  if (recs.length === 0) {
    recs.push({
      id: 'maintenance',
      focusArea: 'Peak Mechanics Maintenance',
      observed: 'All key metrics in target range',
      target: 'Maintain consistency',
      whyItMatters:
        'Your core swing metrics are balanced—focus on pitch recognition and sequencing.',
      drills: [
        'Mixed-Speed Machine / Front-Toss: Alternate fastball and changeup timing.',
        '2-Strike Situational Tee: Practice deep-zone contact to all fields.',
      ],
    });
  }

  return recs.slice(0, 4);
}
