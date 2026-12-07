import { SwingRecord } from './csv-export';
import { computeMetricRange } from './stats';

export interface DrillRecommendation {
  id: string;
  focusArea: string;
  observed: string;
  target: string;
  whyItMatters: string;
  drills: string[];
  exercises: string[];
}

function shareOutside(
  values: Array<number | undefined>,
  predicate: (v: number) => boolean
): { count: number; total: number; ratio: number } {
  const valid = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (valid.length === 0) return { count: 0, total: 0, ratio: 0 };
  const count = valid.filter(predicate).length;
  return { count, total: valid.length, ratio: count / valid.length };
}

export function recommendDrills(swings: SwingRecord[]): DrillRecommendation[] {
  if (swings.length === 0) return [];

  const attackVals = swings.map((s) => s.attackAngle);
  const handCastVals = swings.map((s) => s.handCast);
  const triggerVals = swings.map((s) => s.triggerToImpact);
  const barrelVals = swings.map((s) => s.maximumBarrelSpeed);
  const zoneVals = swings.map((s) => s.distanceInTheZone);

  const attack = computeMetricRange(attackVals);
  const handCast = computeMetricRange(handCastVals);
  const trigger = computeMetricRange(triggerVals);
  const barrel = computeMetricRange(barrelVals);
  const zoneDist = computeMetricRange(zoneVals);

  const recs: DrillRecommendation[] = [];

  const lowAttack = shareOutside(attackVals, (v) => v < 2);
  const highAttack = shareOutside(attackVals, (v) => v > 22);
  if ((attack.avg !== null && attack.avg < 2) || lowAttack.ratio >= 0.3) {
    recs.push({
      id: 'attack-angle-low',
      focusArea: 'Flatten / Match Pitch Plane (Attack Angle)',
      observed: `${attack.avg?.toFixed(1) ?? '—'}° avg · ${Math.round(lowAttack.ratio * 100)}% (${lowAttack.count}/${lowAttack.total}) below +2°`,
      target: '+6° to +16°',
      whyItMatters:
        'A downward attack angle reduces line-drive margin and increases ground-ball/pop-up risk.',
      drills: [
        'High-Tee Plane Drill: Set tee belt-to-chest high and drive line drives back up the middle.',
        'Opposite-Field Line-Drive Tee: Keep the barrel behind the ball through contact.',
      ],
      exercises: [
        'Open-Book Thoracic Spine Rotations (2×10/side): Improves upper-back tilt and posture.',
        'Half-Kneeling Cable/Band Chop-to-Lift (3×10/side): Trains upward rotational plane.',
      ],
    });
  } else if ((attack.avg !== null && attack.avg > 22) || highAttack.ratio >= 0.3) {
    recs.push({
      id: 'attack-angle-high',
      focusArea: 'Control Steep Uppercut (Attack Angle)',
      observed: `${attack.avg?.toFixed(1) ?? '—'}° avg · ${Math.round(highAttack.ratio * 100)}% (${highAttack.count}/${highAttack.total}) above +22°`,
      target: '+6° to +18°',
      whyItMatters:
        'Excessive upward angle can cause swings under high fastballs and inconsistent contact.',
      drills: [
        'Top-of-Zone Tee Drill: Hit pitches at the letters with flat, hard line drives.',
        'Short-to-Ball Top-Hand Drill: Keep hands above the barrel through the launch slot.',
      ],
      exercises: [
        'Pallof Press Anti-Rotation Hold (3×10/side): Stabilizes core to prevent early torso dump.',
        'Scapular Wall Slides (2×12): Improves shoulder control through the top of the zone.',
      ],
    });
  }

  const castShare = shareOutside(handCastVals, (v) => v > 5);
  if ((handCast.avg !== null && handCast.avg > 5) || castShare.ratio >= 0.3) {
    recs.push({
      id: 'hand-cast',
      focusArea: 'Tighten Hand Path (Reduce Hand Cast)',
      observed: `${handCast.avg?.toFixed(1) ?? '—'} in avg · ${Math.round(castShare.ratio * 100)}% (${castShare.count}/${castShare.total}) > 5 in`,
      target: '≤ 4.0 in',
      whyItMatters:
        'Casting hands away from the body lengthens the swing and makes inside velocity harder to catch up to.',
      drills: [
        'Fence / Wall Swing Drill: Stand one bat-length from a net/wall to train hands staying inside.',
        'Towel-Under-Arm Connection Drill: Keep a towel tucked under the armpit through launch.',
      ],
      exercises: [
        'Forearm Pronation/Supination with Light Dumbbell (3×12): Builds wrist/forearm control.',
        'Banded Rear-Delt Pull-Aparts (3×15): Strengthens scapular retraction to keep hands connected.',
      ],
    });
  }

  const slowTrigger = shareOutside(triggerVals, (v) => v > 175);
  if ((trigger.avg !== null && trigger.avg > 175) || slowTrigger.ratio >= 0.3) {
    recs.push({
      id: 'trigger-to-impact',
      focusArea: 'Quicker Time to Contact (Trigger to Impact)',
      observed: `${trigger.avg?.toFixed(0) ?? '—'} ms avg · ${Math.round(slowTrigger.ratio * 100)}% (${slowTrigger.count}/${slowTrigger.total}) > 175 ms`,
      target: '135 – 165 ms',
      whyItMatters:
        'Faster trigger-to-impact gives you more time to read pitch spin and location before committing.',
      drills: [
        'Two-Ball Quick-Hands Toss: React late to the called ball color to train explosive launch.',
        'Short-Bat / Choke-Up Rapid Fire Tee: Focus on quickness from load to contact.',
      ],
      exercises: [
        'Med-Ball Rotational Slams (3×8/side): Trains explosive hip-to-hand neural firing.',
        'Plyo-Pushup / Med-Ball Chest Pass (3×6): Builds fast-twitch upper-body push.',
      ],
    });
  }

  const lowBarrel = shareOutside(barrelVals, (v) => v < 58);
  if ((barrel.avg !== null && barrel.avg < 58) || lowBarrel.ratio >= 0.3) {
    recs.push({
      id: 'barrel-speed',
      focusArea: 'Build Bat Speed & Rotational Power',
      observed: `${barrel.avg?.toFixed(1) ?? '—'} mph avg · ${Math.round(lowBarrel.ratio * 100)}% (${lowBarrel.count}/${lowBarrel.total}) < 58 mph`,
      target: '60+ mph',
      whyItMatters:
        'Higher barrel speed directly raises exit velocity ceiling and carries balls deeper into gaps.',
      drills: [
        'Overload / Underload Speed Swings: Alternate heavy/light bat dry swings for neural speed.',
        'Step-Behind / Walk-Through Tee: Train lower-half momentum transferring into hip rotation.',
      ],
      exercises: [
        'Lateral Lunge to Explosive Hip Turn (3×6/side): Builds ground-force leg drive.',
        'Rotational Med-Ball Scoop Toss (3×6/side): Max-intent hip-shoulder separation power.',
      ],
    });
  }

  const shortZone = shareOutside(zoneVals, (v) => v < 30);
  if ((zoneDist.avg !== null && zoneDist.avg < 30) || shortZone.ratio >= 0.3) {
    recs.push({
      id: 'zone-distance',
      focusArea: 'Stay Through the Zone Longer',
      observed: `${zoneDist.avg?.toFixed(1) ?? '—'} in avg · ${Math.round(shortZone.ratio * 100)}% (${shortZone.count}/${shortZone.total}) < 30 in`,
      target: '32+ in',
      whyItMatters:
        'More distance in the zone increases timing margin for off-speed and fastball adjustments.',
      drills: [
        'Two-Tee Extension Drill: Place a second ball 6–8 inches in front to feel full extension.',
        'Deep-to-Front Contact Progression: Alternate hitting deep middle-away and out-front pull.',
      ],
      exercises: [
        '90/90 Hip Internal/External Rotation Switches (2×10): Unlocks fuller hip turn through contact.',
        'Single-Arm Dumbbell Row + Rotation (3×8/side): Strengthens lead-side extension.',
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
      exercises: [
        'Med-Ball Rotational Toss (3×6/side): Maintain explosive rotational power.',
        'Thoracic & Hip Mobility Flow (5 min): Keep movement quality sharp.',
      ],
    });
  }

  return recs.slice(0, 4);
}
