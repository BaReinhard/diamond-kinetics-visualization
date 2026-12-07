'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SwingRecord } from '@/lib/dk/csv-export';
import { buildSwingPlaneGeometry } from '@/lib/dk/swing-plane';

interface BatSwing3DPanelProps {
  swing: SwingRecord;
  swings?: SwingRecord[];
  onSelectSwingIndex?: (index: number) => void;
  projectedExitVelocity?: number;
}

type CameraPreset = 'statcast' | 'statcast-opp' | 'catcher' | 'side';

export function BatSwing3DPanel({
  swing,
  swings = [],
  onSelectSwingIndex,
  projectedExitVelocity,
}: BatSwing3DPanelProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('statcast');
  const [batterHeightIn, setBatterHeightIn] = useState<number>(70);
  const [showStrikeZone, setShowStrikeZone] = useState<boolean>(true);
  const [showBatterDummy, setShowBatterDummy] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(0.5);
  const [loopPlayback, setLoopPlayback] = useState<boolean>(true);

  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(playbackSpeed);
  const loopRef = useRef(loopPlayback);
  const progressRef = useRef(0.72);
  const savedCamPosRef = useRef<THREE.Vector3 | null>(null);
  const savedTargetRef = useRef<THREE.Vector3 | null>(null);

  isPlayingRef.current = isPlaying;
  speedRef.current = playbackSpeed;
  loopRef.current = loopPlayback;

  const applyCameraPreset = (nextPreset: CameraPreset) => {
    setPreset(nextPreset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (nextPreset === 'statcast') {
      cam.position.set(-4.8, 4.2, -5.8);
      ctrl.target.set(0, 2.2, 1.2);
    } else if (nextPreset === 'statcast-opp') {
      cam.position.set(4.8, 4.2, -5.8);
      ctrl.target.set(0, 2.2, 1.2);
    } else if (nextPreset === 'catcher') {
      cam.position.set(0, 3.0, -6.8);
      ctrl.target.set(0, 2.3, 0.8);
    } else {
      cam.position.set(-7.5, 2.8, 0.8);
      ctrl.target.set(0, 2.3, 0.8);
    }
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = 400;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#071327');

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    if (savedCamPosRef.current) {
      camera.position.copy(savedCamPosRef.current);
    } else {
      camera.position.set(-4.8, 4.2, -5.8);
    }
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.screenSpacePanning = true;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
    if (savedTargetRef.current) {
      controls.target.copy(savedTargetRef.current);
    } else {
      controls.target.set(0, 2.2, 1.2);
    }
    controls.update();
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight.position.set(5, 10, -4);
    scene.add(dirLight);

    // Dark stadium floor perspective grid
    const grid = new THREE.GridHelper(28, 28, 0x25426b, 0x162b4d);
    scene.add(grid);

    // Home Plate (pointed tip faces -z toward catcher; flat 17" edge faces +z toward pitcher)
    const plateShape = new THREE.Shape();
    plateShape.moveTo(-0.71, 0);
    plateShape.lineTo(0.71, 0);
    plateShape.lineTo(0.71, 0.71);
    plateShape.lineTo(0, 1.42);
    plateShape.lineTo(-0.71, 0.71);
    plateShape.closePath();
    const plateGeo = new THREE.ShapeGeometry(plateShape);
    plateGeo.rotateX(-Math.PI / 2);
    const plateMesh = new THREE.Mesh(
      plateGeo,
      new THREE.MeshBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    plateMesh.position.set(0, 0.01, 0.7);
    scene.add(plateMesh);

    // Generated Strike Zone based on adjustable batter height
    if (showStrikeZone) {
      const zoneW = 17 / 12; // 17 inches
      const zoneBottom = (batterHeightIn * 0.27) / 12;
      const zoneTop = (batterHeightIn * 0.535) / 12;
      const zoneH = Math.max(0.5, zoneTop - zoneBottom);
      const zoneGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(zoneW, zoneH, zoneW));
      const zoneLines = new THREE.LineSegments(
        zoneGeo,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
      );
      zoneLines.position.set(0, zoneBottom + zoneH / 2, 0.2);
      scene.add(zoneLines);
    }

    // Batter's Boxes
    [-2.4, 2.4].forEach((bx) => {
      const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.6, 0.01, 5.0));
      const boxLines = new THREE.LineSegments(
        boxGeo,
        new THREE.LineBasicMaterial({ color: 0x3b5b8c })
      );
      boxLines.position.set(bx, 0.01, 0.2);
      scene.add(boxLines);
    });

    const geom = buildSwingPlaneGeometry(swing);

    // Translucent swept bat-path ribbon
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < geom.barrelPath.length; i += 1) {
      const b = geom.barrelPath[i];
      const h = geom.handlePath[i];
      positions.push(h.x, h.y, h.z, b.x, b.y, b.z);
      if (i < geom.barrelPath.length - 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ribbonGeo.setIndex(indices);
    ribbonGeo.computeVertexNormals();
    scene.add(
      new THREE.Mesh(
        ribbonGeo,
        new THREE.MeshStandardMaterial({
          color: 0xcaab52,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.6,
        })
      )
    );

    // Radial rib lines
    const ribVerts: number[] = [];
    for (let i = 0; i < geom.barrelPath.length; i += 2) {
      const h = geom.handlePath[i];
      const b = geom.barrelPath[i];
      ribVerts.push(h.x, h.y, h.z, b.x, b.y, b.z);
    }
    const ribGeo = new THREE.BufferGeometry();
    ribGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribVerts, 3));
    scene.add(
      new THREE.LineSegments(
        ribGeo,
        new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 })
      )
    );

    // Glowing cyan barrel-path spline
    const barrelCurve = new THREE.CatmullRomCurve3(
      geom.barrelPath.map((p) => new THREE.Vector3(p.x, p.y, p.z))
    );
    scene.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(barrelCurve, 48, 0.045, 8, false),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      )
    );

    // 3D Tapered Bat at Impact
    const handleVec = new THREE.Vector3(geom.batHandle.x, geom.batHandle.y, geom.batHandle.z);
    const tipVec = new THREE.Vector3(geom.batBarrelTip.x, geom.batBarrelTip.y, geom.batBarrelTip.z);
    const batDir = new THREE.Vector3().subVectors(tipVec, handleVec);
    const batMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.045, batDir.length(), 16),
      new THREE.MeshStandardMaterial({ color: 0xd6b47c, roughness: 0.4 })
    );
    batMesh.position.copy(handleVec).addScaledVector(batDir, 0.5);
    batMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), batDir.clone().normalize());
    scene.add(batMesh);

    // Vertical Bat Angle horizontal reference line & gold arc at bat handle
    const isLefty = swing.battingOrientation.toLowerCase().includes('left');
    const sideSign = isLefty ? -1 : 1;
    const vbaRad = ((swing.verticalBatAngle ?? -20) * Math.PI) / 180;
    const refLen = 1.6;
    const horizEnd = new THREE.Vector3(
      handleVec.x - sideSign * refLen,
      handleVec.y,
      handleVec.z
    );
    const refLineGeo = new THREE.BufferGeometry().setFromPoints([handleVec, horizEnd]);
    scene.add(
      new THREE.Line(
        refLineGeo,
        new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.1, gapSize: 0.08 })
      )
    );
    const vbaArcPts: THREE.Vector3[] = [];
    const arcR = 1.1;
    for (let i = 0; i <= 14; i += 1) {
      const a = (vbaRad * i) / 14;
      vbaArcPts.push(
        new THREE.Vector3(
          handleVec.x - sideSign * Math.cos(a) * arcR,
          handleVec.y + Math.sin(a) * arcR,
          handleVec.z
        )
      );
    }
    scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(vbaArcPts),
        new THREE.LineBasicMaterial({ color: 0xfacc15 })
      )
    );

    // Height-scaled 3D Batter Dummy with hip/torso rotation & stride
    const stanceHeightFt = (batterHeightIn / 12) * 0.9; // ~10% batting stance crouch
    const stanceX = isLefty ? -2.15 : 2.15;
    const hipY = stanceHeightFt * 0.45;
    const shoulderY = stanceHeightFt * 0.78;
    const headY = stanceHeightFt * 0.9;

    const dummyMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.45,
      roughness: 0.7,
    });

    const makeBodySeg = (rTop: number, rBot: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1, 10), dummyMat);
      m.visible = showBatterDummy;
      scene.add(m);
      return m;
    };

    const backLegMesh = makeBodySeg(0.16, 0.12);
    const leadLegMesh = makeBodySeg(0.16, 0.12);

    const upperBodyGroup = new THREE.Group();
    upperBodyGroup.position.set(stanceX, hipY, 0.2);
    upperBodyGroup.visible = showBatterDummy;
    scene.add(upperBodyGroup);

    const torsoLen = shoulderY - hipY;
    const torsoMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.22, torsoLen, 10),
      dummyMat
    );
    torsoMesh.position.set(0, torsoLen / 2, 0);
    upperBodyGroup.add(torsoMesh);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), dummyMat);
    headMesh.position.set(0, headY - hipY, 0);
    upperBodyGroup.add(headMesh);

    const backShoulderLocal = new THREE.Vector3(0, torsoLen - 0.05, -0.32);
    const leadShoulderLocal = new THREE.Vector3(0, torsoLen - 0.05, 0.32);
    const backShoulder = new THREE.Vector3();
    const leadShoulder = new THREE.Vector3();

    // Baseball & launch trajectory (offset forward by barrelRadius + ballRadius so surfaces kiss)
    const contactOffsetZ = 0.23;
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    ballMesh.position.set(geom.impactPoint.x, geom.impactPoint.y, geom.impactPoint.z + contactOffsetZ);
    scene.add(ballMesh);

    scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(
          geom.launchPath.map((p) => new THREE.Vector3(p.x, p.y, p.z + contactOffsetZ))
        ),
        new THREE.LineBasicMaterial({ color: 0xc084fc })
      )
    );

    scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(
          geom.launchWedgeArc.map((p) => new THREE.Vector3(p.x, p.y, p.z + contactOffsetZ))
        ),
        new THREE.LineBasicMaterial({ color: 0xffffff })
      )
    );

    // Articulated 2-segment arms (Shoulder -> Elbow -> Hand) updated each frame
    const armMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.45,
      roughness: 0.7,
    });
    const makeArmSeg = (r1: number, r2: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, 1, 10), armMat);
      m.visible = showBatterDummy;
      scene.add(m);
      return m;
    };
    const backUpper = makeArmSeg(0.1, 0.085);
    const backFore = makeArmSeg(0.085, 0.07);
    const leadUpper = makeArmSeg(0.1, 0.085);
    const leadFore = makeArmSeg(0.085, 0.07);

    const placeSeg = (mesh: THREE.Mesh, p1: THREE.Vector3, p2: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.01) return;
      mesh.scale.set(1, len, 1);
      mesh.position.copy(p1).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    };

    const samplePath = (path: { x: number; y: number; z: number }[], t: number) => {
      const clamped = Math.max(0, Math.min(1, t));
      const fIdx = clamped * (path.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(path.length - 1, i0 + 1);
      const frac = fIdx - i0;
      return new THREE.Vector3(
        path[i0].x + (path[i1].x - path[i0].x) * frac,
        path[i0].y + (path[i1].y - path[i0].y) * frac,
        path[i0].z + (path[i1].z - path[i0].z) * frac
      );
    };

    const updatePoseAt = (t: number) => {
      const hPos = samplePath(geom.handlePath, t);
      const bPos = samplePath(geom.barrelPath, t);
      const dir = new THREE.Vector3().subVectors(bPos, hPos);
      const len = dir.length();
      if (len > 0.01) {
        batMesh.position.copy(hPos).addScaledVector(dir, 0.5);
        batMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      }

      if (showBatterDummy) {
        // Torso & hip rotation: coiled (+22 deg) -> open (-38 deg at impact -> -55 deg follow-through)
        const rotDeg = t < 0.72 ? 22 - (t / 0.72) * 60 : -38 - ((t - 0.72) / 0.28) * 17;
        upperBodyGroup.rotation.y = ((rotDeg * Math.PI) / 180) * -sideSign;
        upperBodyGroup.updateMatrixWorld(true);

        backShoulder.copy(backShoulderLocal).applyMatrix4(upperBodyGroup.matrixWorld);
        leadShoulder.copy(leadShoulderLocal).applyMatrix4(upperBodyGroup.matrixWorld);

        // Stride & back-leg drive
        const strideT = Math.min(1, t / 0.45);
        const leadFootZ = 0.65 + strideT * 0.45;
        const backFootZ = -0.35 + Math.max(0, (t - 0.3) / 0.7) * 0.15;
        placeSeg(backLegMesh, new THREE.Vector3(stanceX, 0, backFootZ), new THREE.Vector3(stanceX, hipY, 0.05));
        placeSeg(leadLegMesh, new THREE.Vector3(stanceX, 0, leadFootZ), new THREE.Vector3(stanceX, hipY, 0.35));

        const backElbow = new THREE.Vector3()
          .addVectors(backShoulder, hPos)
          .multiplyScalar(0.5)
          .add(new THREE.Vector3(sideSign * 0.25, -0.42, -0.22));
        const leadElbow = new THREE.Vector3()
          .addVectors(leadShoulder, hPos)
          .multiplyScalar(0.5)
          .add(new THREE.Vector3(sideSign * 0.12, -0.22, 0.18));
        placeSeg(backUpper, backShoulder, backElbow);
        placeSeg(backFore, backElbow, hPos);
        placeSeg(leadUpper, leadShoulder, leadElbow);
        placeSeg(leadFore, leadElbow, hPos);
      }

      if (t < 0.72) {
        ballMesh.position.set(geom.impactPoint.x, geom.impactPoint.y, geom.impactPoint.z + contactOffsetZ);
      } else {
        const launchT = (t - 0.72) / 0.28;
        const lPos = samplePath(geom.launchPath, launchT);
        ballMesh.position.set(lPos.x, lPos.y, lPos.z + contactOffsetZ);
      }
    };

    updatePoseAt(progressRef.current);

    let animId = 0;
    let lastTime = performance.now();
    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (isPlayingRef.current) {
        let nextT = progressRef.current + dt * 0.65 * speedRef.current;
        if (nextT >= 1) {
          if (loopRef.current) {
            nextT = 0;
          } else {
            nextT = 1;
            setIsPlaying(false);
          }
        }
        progressRef.current = nextT;
        updatePoseAt(nextT);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      savedCamPosRef.current = camera.position.clone();
      savedTargetRef.current = controls.target.clone();
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
    };
  }, [swing, batterHeightIn, showStrikeZone, showBatterDummy]);

  const displayEv = projectedExitVelocity ?? swing.potentialExitVelocity;
  const currentPos = swings.findIndex((s) => s.index === swing.index);

  return (
    <div className="bat-3d-wrap">
      <div className="bat-3d-header">
        <div className="bat-3d-presets" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          {swings.length > 0 && onSelectSwingIndex && (
            <>
              <button
                type="button"
                className="button secondary"
                disabled={currentPos <= 0}
                onClick={() => onSelectSwingIndex(swings[currentPos - 1].index)}
              >
                Prev
              </button>
              <select
                aria-label="Select pitch or swing"
                className="zone-select"
                value={swing.index}
                onChange={(e) => onSelectSwingIndex(Number(e.target.value))}
              >
                {swings.map((s) => (
                  <option key={s.swingUuid || s.index} value={s.index}>
                    Swing #{s.index} ({s.maximumBarrelSpeed?.toFixed(1) ?? '—'} mph)
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button secondary"
                disabled={currentPos < 0 || currentPos >= swings.length - 1}
                onClick={() => onSelectSwingIndex(swings[currentPos + 1].index)}
              >
                Next
              </button>
            </>
          )}
          <button
            type="button"
            className="button"
            onClick={() => {
              if (!isPlaying && progressRef.current >= 1) {
                progressRef.current = 0;
              }
              setIsPlaying((p) => !p);
            }}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <select
            aria-label="Playback speed"
            className="zone-select"
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
          >
            <option value={0.25}>0.25x</option>
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
          </select>
          <label className="zone-toggle">
            <input
              type="checkbox"
              checked={loopPlayback}
              onChange={(e) => setLoopPlayback(e.target.checked)}
            />
            Loop
          </label>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setIsPlaying(false);
              progressRef.current = 0.72;
            }}
          >
            Impact
          </button>
          <label className="zone-toggle">
            <input
              type="checkbox"
              checked={showBatterDummy}
              onChange={(e) => setShowBatterDummy(e.target.checked)}
            />
            Batter
          </label>
          <label className="zone-toggle">
            <input
              type="checkbox"
              checked={showStrikeZone}
              onChange={(e) => setShowStrikeZone(e.target.checked)}
            />
            Zone ({Math.floor(batterHeightIn / 12)}&apos;{batterHeightIn % 12}&quot;)
          </label>
          {showStrikeZone && (
            <input
              type="range"
              min={54}
              max={80}
              value={batterHeightIn}
              onChange={(e) => setBatterHeightIn(Number(e.target.value))}
              aria-label="Batter height in inches"
              style={{ width: 85 }}
            />
          )}
        </div>
        <div className="bat-3d-presets">
          <button
            type="button"
            className={`button ${preset === 'statcast' ? '' : 'secondary'}`}
            onClick={() => applyCameraPreset('statcast')}
          >
            3/4 Statcast
          </button>
          <button
            type="button"
            className={`button ${preset === 'statcast-opp' ? '' : 'secondary'}`}
            onClick={() => applyCameraPreset('statcast-opp')}
          >
            3/4 Opposite
          </button>
          <button
            type="button"
            className={`button ${preset === 'catcher' ? '' : 'secondary'}`}
            onClick={() => applyCameraPreset('catcher')}
          >
            Catcher&apos;s View
          </button>
          <button
            type="button"
            className={`button ${preset === 'side' ? '' : 'secondary'}`}
            onClick={() => applyCameraPreset('side')}
          >
            Side View
          </button>
        </div>
      </div>

      <div className="bat-3d-stage">
        <div ref={mountRef} className="bat-3d-canvas" />

        <div className="bat-hud-top-right">
          <div className="hud-label">
            {projectedExitVelocity !== undefined ? 'PROJECTED EXIT VELO' : 'POTENTIAL EV (EST.)'}
          </div>
          <div className="hud-big-value">
            {displayEv !== undefined ? displayEv.toFixed(1) : '—'} <span>MPH</span>
          </div>
          <div className="hud-label" style={{ marginTop: 6 }}>
            POTENTIAL DISTANCE (EST.)
          </div>
          <div className="hud-big-value" style={{ fontSize: '1.35rem' }}>
            {swing.potentialDistance !== undefined ? swing.potentialDistance.toFixed(0) : '—'}{' '}
            <span>FT</span>
          </div>
        </div>

        <div className="bat-hud-bottom-left">
          <div className="hud-stat">
            <span className="hud-stat-val gold">
              {swing.maximumBarrelSpeed !== undefined ? swing.maximumBarrelSpeed.toFixed(1) : '—'}
            </span>
            <span className="hud-stat-lbl">BAT SPEED (MPH)</span>
          </div>
          <div className="hud-stat">
            <span className="hud-stat-val cyan">
              {swing.distanceInTheZone !== undefined ? swing.distanceInTheZone.toFixed(1) : '—'}
            </span>
            <span className="hud-stat-lbl">DIST. IN ZONE (IN)</span>
          </div>
          <div className="hud-stat">
            <span className="hud-stat-val white">
              {swing.attackAngle !== undefined ? `${swing.attackAngle.toFixed(0)}°` : '—'}
            </span>
            <span className="hud-stat-lbl">ATTACK ANGLE</span>
          </div>
          <div className="hud-stat">
            <span className="hud-stat-val white">
              {swing.verticalBatAngle !== undefined ? `${swing.verticalBatAngle.toFixed(0)}°` : '—'}
            </span>
            <span className="hud-stat-lbl">VERTICAL BAT ANGLE</span>
          </div>
        </div>
      </div>
    </div>
  );
}
