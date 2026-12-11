"use client";

/**
 * StudioStage — the "photo studio" look for the 3D build guides.
 *
 * - Soft image-based light from an in-scene studio (drei Lightformers, so
 *   there is no HDRI to download), plus one sun-like key light for shadows.
 * - Neutral tone mapping, so pine stays pale pine instead of ACES orange.
 * - Soft (PCSS) shadows, ambient occlusion in the creases between boards
 *   (N8AO), and a gray seamless floor that fades into the backdrop with fog.
 * - A quality tier: phones/tablets get half-resolution AO, fewer shadow
 *   samples and a capped pixel ratio; desktops get the full set.
 *
 * The floor itself is placed by the scene (it knows where the bottom of the
 * model is); StudioFloor is exported for that.
 */

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh } from "three";
import { Environment, Lightformer, SoftShadows } from "@react-three/drei";
import { EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

export const STUDIO_BG = "#d9dcdf";

export type StudioQuality = "high" | "low";

/** "low" on touch-first or small screens. Starts "low" on the server. */
export function useStudioQuality(): StudioQuality {
  const [q, setQ] = useState<StudioQuality>("low");
  useEffect(() => {
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    setQ(coarse || small ? "low" : "high");
  }, []);
  return q;
}

/** Canvas dpr range for a tier. */
export function studioDpr(q: StudioQuality): [number, number] {
  return q === "high" ? [1, 2] : [1, 1.75];
}

/**
 * Lights, environment, fog, soft shadows and post effects.
 * `extent` is the model's largest dimension in scene units: fog and the
 * shadow camera scale from it.
 */
export function StudioStage({ extent, quality }: { extent: number; quality: StudioQuality }) {
  const shadowHalf = Math.max(2, extent * 1.4);
  const fogNear = extent * 7;
  const fogFar = extent * 18;
  return (
    <>
      <color attach="background" args={[STUDIO_BG]} />
      <fog attach="fog" args={[STUDIO_BG, fogNear, fogFar]} />

      <SoftShadows size={18} samples={quality === "high" ? 14 : 8} focus={0.35} />

      {/* Key light: high, front-right, casts the shadows */}
      <directionalLight
        position={[extent * 2.2, extent * 4, extent * 2.6]}
        intensity={1.5}
        color="#fff6ea"
        castShadow
        shadow-mapSize={quality === "high" ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
        shadow-camera-near={0.1}
        shadow-camera-far={extent * 12}
        shadow-bias={-0.0004}
        shadow-normalBias={0.01}
      />
      <hemisphereLight args={["#ffffff", "#b9b4aa", 0.35]} />

      {/* Studio light, baked once into an environment map */}
      <Environment resolution={256} frames={1} environmentIntensity={0.9}>
        <color attach="background" args={["#a4a9ae"]} />
        {/* Big overhead softbox */}
        <Lightformer form="rect" intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 8, 1]} />
        {/* Side strips */}
        <Lightformer form="rect" intensity={1.4} position={[-6, 2, 2]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={1.0} position={[6, 2, -2]} rotation-y={-Math.PI / 2} scale={[6, 4, 1]} />
        {/* Warm front fill */}
        <Lightformer form="rect" intensity={0.8} color="#fff1dc" position={[0, 1.5, 7]} scale={[10, 3, 1]} />
      </Environment>

      <EffectComposer multisampling={quality === "high" ? 4 : 2} enableNormalPass={false}>
        <N8AO
          aoRadius={0.12}
          distanceFalloff={0.6}
          intensity={2.2}
          quality={quality === "high" ? "medium" : "performance"}
          halfRes={quality === "low"}
          color="#2a2118"
        />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </>
  );
}

/**
 * Seamless studio floor (in the parent's units); `size` = width of the plane.
 * `getY` is read every frame, so the floor can follow a model that tips over.
 */
export function StudioFloor({ getY, size }: { getY: () => number; size: number }) {
  const ref = useRef<Mesh>(null);
  useFrame(() => {
    if (ref.current) ref.current.position.y = getY();
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position={[0, getY(), 0]} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial color="#bfc2c5" roughness={0.92} metalness={0} />
    </mesh>
  );
}
