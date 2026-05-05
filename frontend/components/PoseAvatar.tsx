"use client";

/**
 * PoseAvatar — 3D humanoid figure driven by MediaPipe landmarks.
 *
 * Landmark indices (MediaPipe Pose 33):
 *   0  nose        7/8  ear        11/12 shoulder
 *  13/14 elbow    15/16 wrist      23/24 hip
 *  25/26 knee     27/28 ankle      29/30 heel     31/32 foot_index
 */

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment, Float } from "@react-three/drei";
import * as THREE from "three";
import type { Landmark } from "@/hooks/usePoseLandmarks";

// ──────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────
const SCALE = 2.2; // world units for normalized landmarks

// Skeleton segments: [startIdx, endIdx, color, radius]
const SKELETON: [number, number, string, number][] = [
  // Head
  [0, 7, "#a78bfa", 0.018],
  [0, 8, "#a78bfa", 0.018],
  [7, 3, "#a78bfa", 0.018],
  [8, 6, "#a78bfa", 0.018],
  // Torso
  [11, 12, "#34d399", 0.04],
  [23, 24, "#34d399", 0.04],
  [11, 23, "#34d399", 0.03],
  [12, 24, "#34d399", 0.03],
  // Left arm
  [11, 13, "#60a5fa", 0.025],
  [13, 15, "#60a5fa", 0.022],
  [15, 17, "#60a5fa", 0.016],
  [15, 19, "#60a5fa", 0.016],
  // Right arm
  [12, 14, "#f472b6", 0.025],
  [14, 16, "#f472b6", 0.022],
  [16, 18, "#f472b6", 0.016],
  [16, 20, "#f472b6", 0.016],
  // Left leg
  [23, 25, "#fbbf24", 0.03],
  [25, 27, "#fbbf24", 0.025],
  [27, 29, "#fbbf24", 0.018],
  [29, 31, "#fbbf24", 0.016],
  // Right leg
  [24, 26, "#fb923c", 0.03],
  [26, 28, "#fb923c", 0.025],
  [28, 30, "#fb923c", 0.018],
  [30, 32, "#fb923c", 0.016],
];

// Joints to render as spheres: [index, radius]
const JOINTS: [number, number][] = [
  [0, 0.045],  // head/nose
  [11, 0.04], [12, 0.04], // shoulders
  [13, 0.03], [14, 0.03], // elbows
  [15, 0.025],[16, 0.025], // wrists
  [23, 0.035],[24, 0.035], // hips
  [25, 0.03], [26, 0.03], // knees
  [27, 0.025],[28, 0.025], // ankles
];

// ──────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────
function lmToVec3(lm: Landmark, scale = SCALE): THREE.Vector3 {
  return new THREE.Vector3(
    (lm.x - 0.5) * scale,
    -(lm.y - 0.5) * scale,
    -lm.z * scale
  );
}

// Compute quaternion that rotates +Y axis to point from `from` → `to`
const Y_UP = new THREE.Vector3(0, 1, 0);
function boneQuat(from: THREE.Vector3, to: THREE.Vector3): THREE.Quaternion {
  const dir = to.clone().sub(from).normalize();
  if (dir.lengthSq() < 0.0001) return new THREE.Quaternion();
  const q = new THREE.Quaternion().setFromUnitVectors(Y_UP, dir);
  return q;
}

// ──────────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────────
function BoneSegment({
  from,
  to,
  color,
  radius,
}: {
  from: THREE.Vector3;
  to: THREE.Vector3;
  color: string;
  radius: number;
}) {
  const mid = from.clone().lerp(to, 0.5);
  const length = from.distanceTo(to);
  const quat = boneQuat(from, to);

  return (
    <mesh position={mid} quaternion={quat}>
      <cylinderGeometry args={[radius, radius, length, 10, 1]} />
      <meshStandardMaterial
        color={color}
        roughness={0.25}
        metalness={0.45}
        emissive={color}
        emissiveIntensity={0.15}
      />
    </mesh>
  );
}

function JointSphere({
  position,
  radius,
  color = "#ffffff",
}: {
  position: THREE.Vector3;
  radius: number;
  color?: string;
}) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[radius, 14, 14]} />
      <meshStandardMaterial
        color={color}
        roughness={0.2}
        metalness={0.6}
        emissive={color}
        emissiveIntensity={0.2}
      />
    </mesh>
  );
}

// Smooth the landmark positions with lerp every frame
function useSmoothedLandmarks(raw: Landmark[] | undefined, alpha = 0.35) {
  const smoothed = useRef<THREE.Vector3[]>([]);

  if (raw && smoothed.current.length === 0) {
    smoothed.current = raw.map((l) => lmToVec3(l));
  }

  useFrame(() => {
    if (!raw) return;
    raw.forEach((lm, i) => {
      const target = lmToVec3(lm);
      if (!smoothed.current[i]) {
        smoothed.current[i] = target.clone();
      } else {
        smoothed.current[i].lerp(target, alpha);
      }
    });
  });

  return smoothed.current;
}

// ──────────────────────────────────────────────────────────────
// Main Avatar mesh
// ──────────────────────────────────────────────────────────────
function Avatar({ landmarks }: { landmarks: Landmark[] }) {
  const positions = useSmoothedLandmarks(landmarks);

  if (positions.length < 33) return null;

  return (
    <group>
      {/* Bone segments */}
      {SKELETON.map(([si, ei, color, radius], idx) => {
        const from = positions[si];
        const to = positions[ei];
        if (!from || !to) return null;
        return (
          <BoneSegment
            key={idx}
            from={from}
            to={to}
            color={color}
            radius={radius}
          />
        );
      })}

      {/* Joint spheres */}
      {JOINTS.map(([idx, r]) => {
        const pos = positions[idx];
        if (!pos) return null;
        return (
          <JointSphere key={`j-${idx}`} position={pos} radius={r} color="#e2e8f0" />
        );
      })}

      {/* Head sphere derived from nose position */}
      {positions[0] && (
        <mesh position={positions[0].clone().add(new THREE.Vector3(0, 0.07, 0))}>
          <sphereGeometry args={[0.09, 18, 18]} />
          <meshStandardMaterial
            color="#f8fafc"
            roughness={0.3}
            metalness={0.1}
            emissive="#94a3b8"
            emissiveIntensity={0.1}
          />
        </mesh>
      )}
    </group>
  );
}

// Idle floating placeholder when no pose detected
function IdleAvatar() {
  return (
    <Float speed={1.5} rotationIntensity={0.3} floatIntensity={0.4}>
      <mesh>
        <torusKnotGeometry args={[0.3, 0.08, 128, 16]} />
        <meshStandardMaterial
          color="#7c3aed"
          roughness={0.2}
          metalness={0.8}
          wireframe
        />
      </mesh>
    </Float>
  );
}

// ──────────────────────────────────────────────────────────────
// Floor grid
// ──────────────────────────────────────────────────────────────
function Grid() {
  return (
    <gridHelper
      args={[10, 20, "#1e293b", "#0f172a"]}
      position={[0, -1.3, 0]}
    />
  );
}

// ──────────────────────────────────────────────────────────────
// Public component
// ──────────────────────────────────────────────────────────────
interface PoseAvatarProps {
  landmarks: Landmark[] | null;
  className?: string;
}

export function PoseAvatar({ landmarks, className }: PoseAvatarProps) {
  return (
    <div className={className} style={{ width: "100%", height: "100%" }}>
      <Canvas
        camera={{ position: [0, 0.5, 3.5], fov: 55 }}
        gl={{ antialias: true, alpha: true }}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.4} />
        <directionalLight position={[3, 5, 2]} intensity={1.2} castShadow />
        <pointLight position={[-3, 2, -2]} intensity={0.6} color="#818cf8" />
        <pointLight position={[0, -1, 3]} intensity={0.3} color="#34d399" />

        <Environment preset="city" />

        {landmarks && landmarks.length >= 33 ? (
          <Avatar landmarks={landmarks} />
        ) : (
          <IdleAvatar />
        )}

        <Grid />

        <OrbitControls
          enablePan={false}
          minDistance={1.5}
          maxDistance={8}
          target={[0, 0, 0]}
        />
      </Canvas>
    </div>
  );
}