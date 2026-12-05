import { Component, Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Float,
  OrbitControls,
  RoundedBox,
} from "@react-three/drei";
import * as THREE from "three";
import StudentHeroFallback from "./StudentHeroFallback";

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return <StudentHeroFallback isDark={this.props.isDark} />;
    }
    return this.props.children;
  }
}

function createLaptopScreenTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, "#0B1220");
  grad.addColorStop(1, "#111C2F");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // Header
  ctx.fillStyle = "rgba(59,130,246,0.18)";
  ctx.fillRect(0, 0, 512, 44);
  ctx.fillStyle = "#38BDF8";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("FINTRACK", 18, 28);
  ctx.fillStyle = "#10B981";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("● STUDENT DASHBOARD", 342, 27);

  // KPI Cards
  const cards = [
    { x: 18, label: "Balance", val: "₹12,450", col: "#3B82F6" },
    { x: 180, label: "Income", val: "₹18,000", col: "#10B981" },
    { x: 342, label: "Spent", val: "₹5,550", col: "#F43F5E" },
  ];
  cards.forEach((c) => {
    ctx.fillStyle = "rgba(30,41,59,0.92)";
    ctx.beginPath();
    ctx.roundRect(c.x, 58, 150, 68, 12);
    ctx.fill();
    ctx.strokeStyle = c.col;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = "#94A3B8";
    ctx.font = "12px sans-serif";
    ctx.fillText(c.label, c.x + 14, 80);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(c.val, c.x + 14, 110);
  });

  // Bar Chart Area
  ctx.fillStyle = "rgba(30,41,59,0.85)";
  ctx.beginPath();
  ctx.roundRect(18, 142, 290, 158, 14);
  ctx.fill();
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("Monthly Savings & Expenses", 32, 166);

  const bars = [52, 78, 60, 95, 84, 110];
  bars.forEach((bh, i) => {
    const bx = 38 + i * 42;
    ctx.fillStyle = i % 2 === 0 ? "#3B82F6" : "#10B981";
    ctx.beginPath();
    ctx.roundRect(bx, 282 - bh, 22, bh, 5);
    ctx.fill();
  });

  // Category Donut
  ctx.fillStyle = "rgba(30,41,59,0.85)";
  ctx.beginPath();
  ctx.roundRect(322, 142, 170, 158, 14);
  ctx.fill();
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("Top Categories", 336, 166);

  ctx.lineWidth = 14;
  ctx.strokeStyle = "#3B82F6";
  ctx.beginPath();
  ctx.arc(407, 232, 40, 0, Math.PI * 1.25);
  ctx.stroke();

  ctx.strokeStyle = "#10B981";
  ctx.beginPath();
  ctx.arc(407, 232, 40, Math.PI * 1.25, Math.PI * 1.85);
  ctx.stroke();

  ctx.strokeStyle = "#F59E0B";
  ctx.beginPath();
  ctx.arc(407, 232, 40, Math.PI * 1.85, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPhoneScreenTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, 192, 360);
  ctx.fillStyle = "#10B981";
  ctx.beginPath();
  ctx.arc(96, 110, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("₹", 96, 121);
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("UPI Tracked", 96, 180);
  ctx.fillStyle = "#94A3B8";
  ctx.font = "13px sans-serif";
  ctx.fillText("Campus Cafe • ₹120", 96, 206);
  ctx.fillStyle = "#3B82F6";
  ctx.beginPath();
  ctx.roundRect(28, 246, 136, 36, 10);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("Budget 68% OK", 96, 269);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRupeeTexture(bgHex = "#10B981", ringHex = "#34D399") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = ringHex;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 136px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("₹", 128, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCardTexture(primaryColor, secondaryColor, label) {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 320, 200);
  grad.addColorStop(0, primaryColor);
  grad.addColorStop(1, secondaryColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 320, 200);

  ctx.fillStyle = "#FCD34D";
  ctx.beginPath();
  ctx.roundRect(28, 66, 44, 34, 6);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("FINTRACK", 28, 38);
  ctx.font = "bold 14px monospace";
  ctx.fillText("••••  ••••  ••••  4821", 28, 136);
  ctx.font = "12px sans-serif";
  ctx.fillText(label, 28, 168);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBanknoteTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#D1FAE5";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#059669";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 236, 108);
  ctx.fillStyle = "#047857";
  ctx.font = "bold 40px sans-serif";
  ctx.fillText("₹500", 26, 76);
  ctx.fillStyle = "#10B981";
  ctx.beginPath();
  ctx.arc(196, 64, 28, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function RupeeMedallion({ position, radius = 0.22, texture, rimColor, emissiveColor, isDark, phase = 0 }) {
  const ref = useRef();
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.rotation.y = Math.sin(t * 0.9 + phase) * 0.35;
  });

  return (
    <Float speed={2.2} rotationIntensity={0.18} floatIntensity={0.35}>
      <group ref={ref} position={position}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[radius, radius, 0.055, 32]} />
          <meshStandardMaterial color={rimColor} metalness={0.65} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0, 0.029]}>
          <circleGeometry args={[radius * 0.92, 32]} />
          <meshStandardMaterial
            map={texture}
            emissiveMap={texture}
            emissive={emissiveColor}
            emissiveIntensity={isDark ? 0.32 : 0.14}
            roughness={0.28}
          />
        </mesh>
        <mesh position={[0, 0, -0.029]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[radius * 0.92, 32]} />
          <meshStandardMaterial
            map={texture}
            emissiveMap={texture}
            emissive={emissiveColor}
            emissiveIntensity={isDark ? 0.32 : 0.14}
            roughness={0.28}
          />
        </mesh>
      </group>
    </Float>
  );
}

function RotatingCoin({ position, radius = 0.14, isGold = true, speed = 1.4, phase = 0 }) {
  const ref = useRef();
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.rotation.y = t * speed + phase;
    ref.current.position.y = position[1] + Math.sin(t * 1.8 + phase) * 0.08;
  });

  const color = isGold ? "#FBBF24" : "#E2E8F0";
  const rimColor = isGold ? "#D97706" : "#94A3B8";

  return (
    <group ref={ref} position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[radius, radius, 0.042, 28]} />
        <meshStandardMaterial color={color} metalness={0.86} roughness={0.18} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.78, 0.014, 10, 24]} />
        <meshStandardMaterial color={rimColor} metalness={0.9} roughness={0.22} />
      </mesh>
    </group>
  );
}

function AnimatedHologramBars({ position }) {
  const barRefs = [useRef(), useRef(), useRef(), useRef()];
  const baseHeights = [0.28, 0.48, 0.36, 0.62];

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    barRefs.forEach((ref, i) => {
      if (!ref.current) return;
      const scaleY = 1 + Math.sin(t * 2.2 + i * 0.9) * 0.18;
      ref.current.scale.y = scaleY;
      ref.current.position.y = (baseHeights[i] * scaleY) / 2;
    });
  });

  return (
    <Float speed={2} rotationIntensity={0.14} floatIntensity={0.25}>
      <group position={position}>
        <RoundedBox args={[0.82, 0.06, 0.34]} radius={0.025} position={[0, -0.03, 0]}>
          <meshStandardMaterial color="#1E293B" metalness={0.5} roughness={0.3} />
        </RoundedBox>
        {baseHeights.map((h, i) => (
          <mesh key={i} ref={barRefs[i]} position={[-0.27 + i * 0.18, h / 2, 0]}>
            <boxGeometry args={[0.11, h, 0.12]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? "#3B82F6" : "#10B981"}
              emissive={i % 2 === 0 ? "#2563EB" : "#059669"}
              emissiveIntensity={0.45}
              roughness={0.25}
            />
          </mesh>
        ))}
      </group>
    </Float>
  );
}

function AnimatedSavingsJar({ position }) {
  const coinsRef = useRef();

  useFrame((state) => {
    if (!coinsRef.current) return;
    const t = state.clock.elapsedTime;
    coinsRef.current.position.y = -0.06 + Math.sin(t * 2.0) * 0.025;
  });

  return (
    <Float speed={1.7} rotationIntensity={0.08} floatIntensity={0.18}>
      <group position={position}>
        <mesh castShadow>
          <cylinderGeometry args={[0.22, 0.22, 0.52, 28]} />
          <meshPhysicalMaterial
            color="#BAE6FD"
            transparent
            opacity={0.34}
            roughness={0.1}
            metalness={0.08}
            reflectivity={0.9}
          />
        </mesh>
        <mesh position={[0, 0.28, 0]} castShadow>
          <cylinderGeometry args={[0.23, 0.23, 0.065, 28]} />
          <meshStandardMaterial color="#3B82F6" metalness={0.7} roughness={0.25} />
        </mesh>
        <group ref={coinsRef}>
          {[0, 0.06, 0.12, 0.18].map((yOff, idx) => (
            <mesh key={idx} position={[0, -0.12 + yOff, 0]}>
              <cylinderGeometry args={[0.155, 0.155, 0.042, 20]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? "#10B981" : "#FBBF24"}
                emissive={idx % 2 === 0 ? "#059669" : "#D97706"}
                emissiveIntensity={0.3}
                metalness={0.75}
                roughness={0.2}
              />
            </mesh>
          ))}
        </group>
      </group>
    </Float>
  );
}

function StudentWorkspace({ isDark }) {
  const rootGroup = useRef();
  const torsoRef = useRef();
  const headRef = useRef();
  const leftArmRef = useRef();
  const rightArmRef = useRef();

  const textures = useMemo(() => {
    const laptopTex = createLaptopScreenTexture();
    const phoneTex = createPhoneScreenTexture();
    const rupeeEmeraldTex = createRupeeTexture("#059669", "#34D399");
    const rupeeBlueTex = createRupeeTexture("#2563EB", "#60A5FA");
    const cardBlueTex = createCardTexture("#1D4ED8", "#0EA5E9", "STUDENT DEBIT");
    const cardGreenTex = createCardTexture("#047857", "#10B981", "SAVINGS CARD");
    const noteTex = createBanknoteTexture();
    return {
      laptopTex,
      phoneTex,
      rupeeEmeraldTex,
      rupeeBlueTex,
      cardBlueTex,
      cardGreenTex,
      noteTex,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
    };
  }, [textures]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (rootGroup.current) {
      const targetRotY = state.pointer.x * 0.14;
      const targetRotX = -state.pointer.y * 0.07;
      rootGroup.current.rotation.y = THREE.MathUtils.lerp(
        rootGroup.current.rotation.y,
        targetRotY,
        0.05
      );
      rootGroup.current.rotation.x = THREE.MathUtils.lerp(
        rootGroup.current.rotation.x,
        targetRotX,
        0.05
      );
    }

    if (torsoRef.current) {
      torsoRef.current.position.y = 0.24 + Math.sin(t * 1.8) * 0.015;
    }
    if (headRef.current) {
      headRef.current.rotation.x = 0.16 + Math.sin(t * 1.2) * 0.03;
      headRef.current.rotation.y = Math.sin(t * 0.8) * 0.04;
    }
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = -0.82 + Math.sin(t * 7.2) * 0.035;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = -0.82 + Math.cos(t * 7.8) * 0.035;
    }
  });

  const deskColor = isDark ? "#1E293B" : "#E2E8F0";
  const deskLegColor = isDark ? "#334155" : "#94A3B8";
  const hoodieColor = isDark ? "#2563EB" : "#1D4ED8";
  const skinColor = "#F1C29B";
  const hairColor = "#0F172A";

  return (
    <group ref={rootGroup} position={[0, -0.45, 0]}>
      {/* Modern Study Desk */}
      <group position={[0, 0, 0.15]}>
        <RoundedBox
          args={[3.2, 0.12, 1.55]}
          radius={0.04}
          position={[0, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={deskColor} roughness={0.38} metalness={0.2} />
        </RoundedBox>
        <RoundedBox args={[1.65, 0.015, 0.78]} radius={0.01} position={[0.08, 0.068, 0]}>
          <meshStandardMaterial color={isDark ? "#0F172A" : "#CBD5E1"} roughness={0.85} />
        </RoundedBox>
        {[-1.38, 1.38].map((lx) => (
          <mesh key={lx} position={[lx, -0.55, 0]} castShadow>
            <boxGeometry args={[0.09, 1.0, 1.15]} />
            <meshStandardMaterial color={deskLegColor} metalness={0.6} roughness={0.35} />
          </mesh>
        ))}
      </group>

      {/* Stylized Modern College Student Seated in 3/4 Profile (Left-Back) */}
      <group position={[-0.78, 0, 0.18]} rotation={[0, 1.02, 0]}>
        {/* Ergonomic Chair */}
        <mesh position={[0, -0.52, -0.05]}>
          <cylinderGeometry args={[0.06, 0.06, 0.52, 16]} />
          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
        </mesh>
        <RoundedBox args={[0.68, 0.1, 0.62]} radius={0.04} position={[0, -0.24, 0.04]} castShadow>
          <meshStandardMaterial color="#1E293B" roughness={0.5} />
        </RoundedBox>
        <RoundedBox args={[0.62, 0.72, 0.09]} radius={0.04} position={[0, 0.22, -0.26]} castShadow>
          <meshStandardMaterial color="#0F172A" roughness={0.45} />
        </RoundedBox>

        {/* Seated Lower Body */}
        <RoundedBox args={[0.52, 0.2, 0.42]} radius={0.06} position={[0, -0.08, 0.1]}>
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </RoundedBox>

        {/* Student Upper Body */}
        <group ref={torsoRef} position={[0, 0.24, 0]}>
          <RoundedBox args={[0.58, 0.66, 0.36]} radius={0.1} position={[0, 0.12, 0]} castShadow>
            <meshStandardMaterial color={hoodieColor} roughness={0.52} />
          </RoundedBox>
          <mesh position={[0, 0.43, 0.02]}>
            <torusGeometry args={[0.16, 0.052, 12, 24]} />
            <meshStandardMaterial color="#10B981" roughness={0.45} />
          </mesh>

          {/* Arms reaching toward laptop keyboard */}
          <group ref={leftArmRef} position={[-0.34, 0.22, 0.12]} rotation={[-0.82, 0.18, 0.1]}>
            <RoundedBox args={[0.15, 0.54, 0.15]} radius={0.06} position={[0, -0.22, 0.12]} castShadow>
              <meshStandardMaterial color={hoodieColor} roughness={0.52} />
            </RoundedBox>
            <mesh position={[0, -0.49, 0.14]}>
              <sphereGeometry args={[0.072, 14, 14]} />
              <meshStandardMaterial color={skinColor} roughness={0.5} />
            </mesh>
          </group>

          <group ref={rightArmRef} position={[0.34, 0.22, 0.12]} rotation={[-0.82, -0.18, -0.1]}>
            <RoundedBox args={[0.15, 0.54, 0.15]} radius={0.06} position={[0, -0.22, 0.12]} castShadow>
              <meshStandardMaterial color={hoodieColor} roughness={0.52} />
            </RoundedBox>
            <mesh position={[0, -0.49, 0.14]}>
              <sphereGeometry args={[0.072, 14, 14]} />
              <meshStandardMaterial color={skinColor} roughness={0.5} />
            </mesh>
          </group>

          {/* Clean Modern Sculpted Head & Headphones (Architectural Silhouette) */}
          <group ref={headRef} position={[0, 0.67, 0.04]}>
            <mesh position={[0, -0.15, 0]}>
              <cylinderGeometry args={[0.075, 0.085, 0.14, 16]} />
              <meshStandardMaterial color={skinColor} roughness={0.5} />
            </mesh>
            <mesh castShadow>
              <sphereGeometry args={[0.215, 24, 24]} />
              <meshStandardMaterial color={skinColor} roughness={0.46} />
            </mesh>
            {/* Modern Hair Cap */}
            <mesh position={[0, 0.065, -0.025]} castShadow>
              <sphereGeometry args={[0.225, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
              <meshStandardMaterial color={hairColor} roughness={0.62} />
            </mesh>
            {/* Sleek Over-Ear Studio Headphones */}
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <torusGeometry args={[0.23, 0.018, 10, 24, Math.PI]} />
              <meshStandardMaterial color="#38BDF8" metalness={0.6} roughness={0.25} />
            </mesh>
            <mesh position={[-0.22, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.07, 0.07, 0.045, 16]} />
              <meshStandardMaterial color="#0F172A" metalness={0.5} roughness={0.3} />
            </mesh>
            <mesh position={[0.22, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.07, 0.07, 0.045, 16]} />
              <meshStandardMaterial color="#0F172A" metalness={0.5} roughness={0.3} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Open Laptop Turned 3/4 So BOTH Student & Camera Clearly See the Glowing FINTRACK Screen */}
      <group position={[0.22, 0.085, -0.05]} rotation={[0, -0.68, 0]}>
        {/* Laptop Base */}
        <RoundedBox args={[0.96, 0.032, 0.6]} radius={0.012} castShadow>
          <meshStandardMaterial color="#94A3B8" metalness={0.78} roughness={0.22} />
        </RoundedBox>
        {/* Keyboard & Trackpad */}
        <mesh position={[0, 0.018, 0.04]}>
          <boxGeometry args={[0.78, 0.005, 0.28]} />
          <meshStandardMaterial color="#0F172A" roughness={0.7} />
        </mesh>
        {/* Screen Lid (hinged at back -z, facing +z toward student & camera) */}
        <group position={[0, 0.02, -0.28]} rotation={[-0.22, 0, 0]}>
          <RoundedBox args={[0.96, 0.6, 0.024]} radius={0.012} position={[0, 0.3, 0]} castShadow>
            <meshStandardMaterial color="#64748B" metalness={0.82} roughness={0.22} />
          </RoundedBox>
          <mesh position={[0, 0.3, 0.014]}>
            <planeGeometry args={[0.88, 0.53]} />
            <meshStandardMaterial
              map={textures.laptopTex}
              emissiveMap={textures.laptopTex}
              emissive="#FFFFFF"
              emissiveIntensity={isDark ? 0.95 : 0.78}
              roughness={0.18}
            />
          </mesh>
          <pointLight position={[0, 0.3, 0.45]} intensity={isDark ? 1.15 : 0.45} distance={2.6} color="#38BDF8" />
        </group>
      </group>

      {/* Desk College Props: Books, Pen Cup, Smartphone, Savings Jar */}
      <group position={[-1.2, 0.11, 0.55]} rotation={[0, 0.25, 0]}>
        <RoundedBox args={[0.4, 0.075, 0.5]} radius={0.015} position={[0, 0, 0]} castShadow>
          <meshStandardMaterial color="#1E40AF" roughness={0.5} />
        </RoundedBox>
        <RoundedBox args={[0.36, 0.07, 0.44]} radius={0.015} position={[0.02, 0.075, 0]} rotation={[0, -0.15, 0]} castShadow>
          <meshStandardMaterial color="#059669" roughness={0.5} />
        </RoundedBox>
        <RoundedBox args={[0.33, 0.055, 0.4]} radius={0.015} position={[-0.01, 0.14, 0.02]} rotation={[0, 0.08, 0]} castShadow>
          <meshStandardMaterial color="#F59E0B" roughness={0.45} />
        </RoundedBox>
      </group>

      <group position={[-1.28, 0.17, -0.35]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.085, 0.075, 0.2, 20]} />
          <meshStandardMaterial color={isDark ? "#334155" : "#F1F5F9"} roughness={0.35} />
        </mesh>
        <mesh position={[-0.02, 0.13, 0.01]} rotation={[0.1, 0, 0.2]}>
          <cylinderGeometry args={[0.011, 0.011, 0.24, 8]} />
          <meshStandardMaterial color="#3B82F6" />
        </mesh>
        <mesh position={[0.03, 0.12, -0.02]} rotation={[-0.12, 0, -0.15]}>
          <cylinderGeometry args={[0.011, 0.011, 0.22, 8]} />
          <meshStandardMaterial color="#10B981" />
        </mesh>
      </group>

      {/* Smartphone Propped on Right Desk Corner */}
      <group position={[1.05, 0.24, 0.45]} rotation={[-0.25, -0.45, 0]}>
        <RoundedBox args={[0.24, 0.44, 0.028]} radius={0.02} castShadow>
          <meshStandardMaterial color="#0F172A" metalness={0.6} roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 0, 0.016]}>
          <planeGeometry args={[0.205, 0.39]} />
          <meshStandardMaterial
            map={textures.phoneTex}
            emissiveMap={textures.phoneTex}
            emissive="#FFFFFF"
            emissiveIntensity={0.85}
          />
        </mesh>
      </group>

      {/* Animated Savings Jar */}
      <AnimatedSavingsJar position={[1.22, 0.34, -0.25]} />

      {/* ============================================================ */}
      {/* FLOATING 3D FINANCIAL OBJECTS                                */}
      {/* ============================================================ */}

      {/* Floating Wallet */}
      <Float speed={2.1} rotationIntensity={0.3} floatIntensity={0.32}>
        <group position={[-1.48, 1.08, 0.15]} rotation={[0.2, 0.45, -0.15]}>
          <RoundedBox args={[0.46, 0.3, 0.1]} radius={0.03} castShadow>
            <meshStandardMaterial color="#0F172A" roughness={0.45} metalness={0.2} />
          </RoundedBox>
          <mesh position={[0.04, 0.13, 0]} rotation={[0, 0, -0.08]}>
            <boxGeometry args={[0.32, 0.13, 0.02]} />
            <meshStandardMaterial color="#10B981" roughness={0.4} />
          </mesh>
          <RoundedBox args={[0.13, 0.09, 0.12]} radius={0.015} position={[0.17, 0, 0]}>
            <meshStandardMaterial color="#FBBF24" metalness={0.85} roughness={0.2} />
          </RoundedBox>
        </group>
      </Float>

      {/* Credit & Debit Cards */}
      <Float speed={1.9} rotationIntensity={0.28} floatIntensity={0.3}>
        <group position={[1.52, 1.12, 0.25]} rotation={[0.16, -0.45, 0.12]}>
          <RoundedBox args={[0.6, 0.37, 0.024]} radius={0.02} castShadow>
            <meshStandardMaterial map={textures.cardBlueTex} metalness={0.45} roughness={0.25} />
          </RoundedBox>
        </group>
      </Float>

      <Float speed={2.2} rotationIntensity={0.24} floatIntensity={0.28}>
        <group position={[1.58, 0.68, -0.22]} rotation={[-0.12, -0.32, -0.08]}>
          <RoundedBox args={[0.56, 0.34, 0.024]} radius={0.02} castShadow>
            <meshStandardMaterial map={textures.cardGreenTex} metalness={0.45} roughness={0.25} />
          </RoundedBox>
        </group>
      </Float>

      {/* Upright 3D Indian Rupee Medallions (₹) */}
      <RupeeMedallion
        position={[-0.95, 1.42, -0.15]}
        radius={0.23}
        texture={textures.rupeeEmeraldTex}
        rimColor="#10B981"
        emissiveColor="#10B981"
        isDark={isDark}
        phase={0.2}
      />

      <RupeeMedallion
        position={[0.85, 1.45, -0.18]}
        radius={0.21}
        texture={textures.rupeeBlueTex}
        rimColor="#3B82F6"
        emissiveColor="#3B82F6"
        isDark={isDark}
        phase={1.6}
      />

      {/* Floating Banknotes */}
      <Float speed={2.3} rotationIntensity={0.4} floatIntensity={0.32}>
        <mesh position={[-1.56, 0.62, -0.2]} rotation={[0.3, 0.45, 0.2]}>
          <boxGeometry args={[0.5, 0.25, 0.015]} />
          <meshStandardMaterial map={textures.noteTex} roughness={0.45} />
        </mesh>
      </Float>

      <Float speed={1.8} rotationIntensity={0.35} floatIntensity={0.28}>
        <mesh position={[0.18, 1.62, -0.45]} rotation={[0.18, -0.25, -0.12]}>
          <boxGeometry args={[0.46, 0.23, 0.015]} />
          <meshStandardMaterial map={textures.noteTex} roughness={0.45} />
        </mesh>
      </Float>

      {/* Rotating Gold & Silver Coins */}
      <RotatingCoin position={[-0.35, 1.05, 0.48]} radius={0.13} isGold speed={1.6} phase={0.2} />
      <RotatingCoin position={[0.78, 0.96, 0.45]} radius={0.12} isGold={false} speed={1.4} phase={1.4} />
      <RotatingCoin position={[-1.25, 1.46, 0.3]} radius={0.11} isGold speed={1.9} phase={2.1} />
      <RotatingCoin position={[1.25, 1.5, 0.1]} radius={0.11} isGold={false} speed={1.7} phase={3.0} />
      <RotatingCoin position={[-0.08, 1.72, 0.1]} radius={0.13} isGold speed={1.3} phase={0.8} />

      {/* Animated Floating 3D Financial Chart Pedestal */}
      <AnimatedHologramBars position={[-0.12, 0.92, -0.62]} />
    </group>
  );
}

export default function StudentFinanceScene({ isDark }) {
  return (
    <WebGLErrorBoundary isDark={isDark}>
      <div className="fintrack-landing-canvas-wrap w-full h-[380px] sm:h-[460px] lg:h-[520px] relative select-none">
        <Suspense fallback={<StudentHeroFallback isDark={isDark} />}>
          <Canvas
            shadows
            dpr={[1, 1.8]}
            camera={{ position: [0.1, 1.32, 4.3], fov: 40 }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          >
            <ambientLight intensity={isDark ? 0.7 : 1.08} />
            <directionalLight
              position={[4, 6, 5]}
              intensity={isDark ? 1.5 : 2.05}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
            />
            <directionalLight
              position={[-4, 3, -3]}
              intensity={isDark ? 1.1 : 0.7}
              color={isDark ? "#3B82F6" : "#93C5FD"}
            />
            <pointLight
              position={[2.5, 2, 1.5]}
              intensity={isDark ? 1.4 : 0.6}
              color="#10B981"
            />

            <StudentWorkspace isDark={isDark} />

            <ContactShadows
              position={[0, -1.5, 0]}
              opacity={isDark ? 0.45 : 0.28}
              scale={8}
              blur={2.4}
              far={3}
            />

            <OrbitControls
              enableZoom={false}
              enablePan={false}
              minPolarAngle={Math.PI / 3.2}
              maxPolarAngle={Math.PI / 2.05}
              minAzimuthAngle={-Math.PI / 5}
              maxAzimuthAngle={Math.PI / 5}
            />
          </Canvas>
        </Suspense>
      </div>
    </WebGLErrorBoundary>
  );
}
