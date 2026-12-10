import { useCallback, useEffect, useRef } from "react";

const ASCII_CHARS = " .:-=+*#%@";

export function AsciiScene({ className = "" }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const mouseRef = useRef({ x: 0.5, y: 0.5 });
  const timeRef = useRef(0);

  const handleMouseMove = useCallback((e) => {
    mouseRef.current = {
      x: e.clientX / window.innerWidth,
      y: e.clientY / window.innerHeight,
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    window.addEventListener("mousemove", handleMouseMove);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = rect?.width || canvas.offsetWidth || 600;
      const h = rect?.height || canvas.offsetHeight || 400;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    resize();
    window.addEventListener("resize", resize);

    const generateTorusKnot = (p, q, segments, tubeSegments) => {
      const points = [];
      for (let i = 0; i < segments; i += 1) {
        for (let j = 0; j < tubeSegments; j += 1) {
          const u = (i / segments) * Math.PI * 2;
          const v = (j / tubeSegments) * Math.PI * 2;
          const r = 2 + Math.cos(q * u);
          const x = r * Math.cos(p * u);
          const y = r * Math.sin(p * u);
          const z = -Math.sin(q * u);
          const tubeRadius = 0.4;
          const nx = Math.cos(p * u) * Math.cos(v);
          const ny = Math.sin(p * u) * Math.cos(v);
          const nz = Math.sin(v);
          points.push({
            x: x + tubeRadius * nx,
            y: y + tubeRadius * ny,
            z: z + tubeRadius * nz,
          });
        }
      }
      return points;
    };

    const torusKnot = generateTorusKnot(2, 3, 110, 14);

    const rotatePoint = (point, angleX, angleY, angleZ) => {
      let { x, y, z } = point;
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);
      const ny = y * cosX - z * sinX;
      const nz = y * sinX + z * cosX;
      y = ny;
      z = nz;

      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const nx = x * cosY + z * sinY;
      z = -x * sinY + z * cosY;
      x = nx;

      const cosZ = Math.cos(angleZ);
      const sinZ = Math.sin(angleZ);
      return {
        x: x * cosZ - y * sinZ,
        y: x * sinZ + y * cosZ,
        z,
      };
    };

    const project = (point, centerX, centerY, scale) => {
      const perspective = 5;
      const factor = perspective / (perspective + point.z);
      return {
        x: centerX + point.x * scale * factor,
        y: centerY + point.y * scale * factor,
        z: point.z,
      };
    };

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width || canvas.offsetWidth;
      const height = rect.height || canvas.offsetHeight;
      if (!width || !height) {
        frameRef.current = requestAnimationFrame(render);
        return;
      }

      const centerX = width * 0.68;
      const centerY = height * 0.5;
      const scale = Math.min(width, height) * 0.25;

      ctx.clearRect(0, 0, width, height);
      const mouseInfluenceX = (mouseRef.current.x - 0.5) * 0.5;
      const mouseInfluenceY = (mouseRef.current.y - 0.5) * 0.5;

      const time = timeRef.current;
      const angleX = time * 0.3 + mouseInfluenceY;
      const angleY = time * 0.5 + mouseInfluenceX;
      const angleZ = time * 0.2;

      const projectedPoints = torusKnot
        .map((point) => project(rotatePoint(point, angleX, angleY, angleZ), centerX, centerY, scale))
        .sort((a, b) => a.z - b.z);

      const charSize = Math.max(12, Math.min(width, height) * 0.025);
      ctx.font = `${charSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      projectedPoints.forEach((point) => {
        const normalizedZ = (point.z + 3) / 6;
        const charIndex = Math.floor(normalizedZ * (ASCII_CHARS.length - 1));
        const char = ASCII_CHARS[Math.max(0, Math.min(ASCII_CHARS.length - 1, charIndex))];
        const brightness = 0.14 + normalizedZ * 0.55;
        const green = Math.floor(175 + normalizedZ * 75);
        ctx.fillStyle = `rgba(${Math.floor(green * 0.65)}, ${green}, ${Math.floor(green * 0.78)}, ${brightness})`;
        ctx.fillText(char, point.x, point.y);
      });

      timeRef.current += 0.008;
      frameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(frameRef.current);
    };
  }, [handleMouseMove]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`absolute inset-0 z-0 pointer-events-none ${className}`}
      style={{ display: "block" }}
    />
  );
}
