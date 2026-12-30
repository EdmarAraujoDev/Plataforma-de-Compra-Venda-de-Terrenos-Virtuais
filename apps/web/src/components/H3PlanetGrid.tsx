import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  getRes0Cells,
  isPentagon,
} from 'h3-js';
import type { LandPlot } from '@virtual-planet/shared';
import { latLngToVector3 } from '../utils/geo';

export interface H3PlanetGridProps {
  radius?: number;
  resolution?: number;
  soldPlots: Map<string, LandPlot>;
  hoveredH3: string | null;
  selectedH3: string | null;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onGridReady?: (totalCells: number) => void;
}

interface BuiltH3Grid {
  fillGeometry: THREE.BufferGeometry;
  lineGeometry: THREE.BufferGeometry;
  soldGeometry: THREE.BufferGeometry;
  faceToH3Index: string[];
  totalCells: number;
}

function appendCellGeometry(
  h3Index: string,
  radius: number,
  color: THREE.Color,
  fillPositions: number[],
  fillNormals: number[],
  fillColors: number[],
  linePositions?: number[],
  faceMap?: string[],
) {
  const [centerLat, centerLng] = cellToLatLng(h3Index);
  const center = latLngToVector3(centerLat, centerLng, radius);
  const boundary = cellToBoundary(h3Index);
  const vertices = boundary.map(([lat, lng]) =>
    latLngToVector3(lat, lng, radius),
  );

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const count = vertices.length;

  for (let i = 0; i < count; i++) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % count];

    if (linePositions) {
      linePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }

    vA.subVectors(p1, center);
    vB.subVectors(p2, center);
    cross.crossVectors(vA, vB);

    const first = cross.dot(center) >= 0 ? p1 : p2;
    const second = cross.dot(center) >= 0 ? p2 : p1;

    fillPositions.push(
      center.x,
      center.y,
      center.z,
      first.x,
      first.y,
      first.z,
      second.x,
      second.y,
      second.z,
    );

    const nCenter = center.clone().normalize();
    const nFirst = first.clone().normalize();
    const nSecond = second.clone().normalize();

    fillNormals.push(
      nCenter.x,
      nCenter.y,
      nCenter.z,
      nFirst.x,
      nFirst.y,
      nFirst.z,
      nSecond.x,
      nSecond.y,
      nSecond.z,
    );

    fillColors.push(
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
    );

    if (faceMap) {
      faceMap.push(h3Index);
    }
  }
}

interface CellHighlightProps {
  h3Index: string | null;
  radius: number;
  fillColor: string;
  fillOpacity: number;
  borderColor: string;
  borderOpacity: number;
}

function CellHighlight({
  h3Index,
  radius,
  fillColor,
  fillOpacity,
  borderColor,
  borderOpacity,
}: CellHighlightProps) {
  const geometries = useMemo(() => {
    if (!h3Index) return null;

    const fillPositions: number[] = [];
    const fillNormals: number[] = [];
    const fillColors: number[] = [];
    const linePositions: number[] = [];
    const color = new THREE.Color(fillColor);

    appendCellGeometry(
      h3Index,
      radius,
      color,
      fillPositions,
      fillNormals,
      fillColors,
      linePositions,
    );

    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(fillPositions, 3),
    );
    fillGeo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(fillNormals, 3),
    );

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );

    return { fillGeo, lineGeo };
  }, [h3Index, radius, fillColor]);

  useEffect(() => {
    return () => {
      geometries?.fillGeo.dispose();
      geometries?.lineGeo.dispose();
    };
  }, [geometries]);

  if (!geometries) return null;

  return (
    <group>
      <mesh geometry={geometries.fillGeo} raycast={() => null}>
        <meshBasicMaterial
          color={fillColor}
          transparent
          opacity={fillOpacity}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>
      <lineSegments geometry={geometries.lineGeo} raycast={() => null}>
        <lineBasicMaterial
          color={borderColor}
          transparent
          opacity={borderOpacity}
          depthWrite={false}
        />
      </lineSegments>
    </group>
  );
}

export function H3PlanetGrid({
  radius = 2.01,
  resolution = 2,
  soldPlots,
  hoveredH3,
  selectedH3,
  onHoverChange,
  onSelectPlot,
  onGridReady,
}: H3PlanetGridProps) {
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const {
    fillGeometry,
    lineGeometry,
    soldGeometry,
    faceToH3Index,
    totalCells,
  } = useMemo<BuiltH3Grid>(() => {
    const res0Cells = getRes0Cells();
    const cells: string[] = [];

    for (const rootCell of res0Cells) {
      cells.push(...cellToChildren(rootCell, resolution));
    }

    const fillPositions: number[] = [];
    const fillNormals: number[] = [];
    const fillColors: number[] = [];
    const linePositions: number[] = [];
    const soldPositions: number[] = [];
    const soldNormals: number[] = [];
    const soldColors: number[] = [];
    const faceMap: string[] = [];

    const hexColor = new THREE.Color('#0ea5e9');
    const pentagonColor = new THREE.Color('#38bdf8');
    const soldColor = new THREE.Color('#a855f7');

    for (const h3Index of cells) {
      const isSold = soldPlots.has(h3Index);
      const cellColor = isSold
        ? soldColor
        : isPentagon(h3Index)
          ? pentagonColor
          : hexColor;

      appendCellGeometry(
        h3Index,
        radius,
        cellColor,
        fillPositions,
        fillNormals,
        fillColors,
        linePositions,
        faceMap,
      );

      if (isSold) {
        appendCellGeometry(
          h3Index,
          radius + 0.002,
          soldColor,
          soldPositions,
          soldNormals,
          soldColors,
        );
      }
    }

    const mergedFill = new THREE.BufferGeometry();
    mergedFill.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(fillPositions, 3),
    );
    mergedFill.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(fillNormals, 3),
    );
    mergedFill.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(fillColors, 3),
    );
    mergedFill.computeBoundingSphere();

    const mergedLines = new THREE.BufferGeometry();
    mergedLines.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );
    mergedLines.computeBoundingSphere();

    const mergedSold = new THREE.BufferGeometry();
    mergedSold.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(soldPositions, 3),
    );
    mergedSold.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(soldNormals, 3),
    );
    mergedSold.computeBoundingSphere();

    return {
      fillGeometry: mergedFill,
      lineGeometry: mergedLines,
      soldGeometry: mergedSold,
      faceToH3Index: faceMap,
      totalCells: cells.length,
    };
  }, [radius, resolution, soldPlots]);

  useEffect(() => {
    onGridReady?.(totalCells);
  }, [onGridReady, totalCells]);

  useEffect(() => {
    return () => {
      fillGeometry.dispose();
      lineGeometry.dispose();
      soldGeometry.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [fillGeometry, lineGeometry, soldGeometry]);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = faceToH3Index[faceIndex];
    if (!h3Index) return;

    document.body.style.cursor = 'pointer';
    if (h3Index !== hoveredH3) {
      onHoverChange(h3Index);
    }
  };

  const handlePointerOut = () => {
    document.body.style.cursor = 'auto';
    if (hoveredH3 !== null) {
      onHoverChange(null);
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();

    if (pointerDownPos.current) {
      const dx = event.clientX - pointerDownPos.current.x;
      const dy = event.clientY - pointerDownPos.current.y;
      if (Math.hypot(dx, dy) >= 5) {
        return;
      }
    }

    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = faceToH3Index[faceIndex];
    if (h3Index) {
      onSelectPlot(h3Index);
    }
  };

  return (
    <group userData={{ faceToH3Index }}>
      {/* Malha principal interativa */}
      <mesh
        geometry={fillGeometry}
        userData={{ faceToH3Index }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.14}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Lotes ocupados (SOLD) */}
      <mesh geometry={soldGeometry} raycast={() => null}>
        <meshBasicMaterial
          color="#a855f7"
          transparent
          opacity={0.42}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Contornos dos hexágonos */}
      <lineSegments geometry={lineGeometry} raycast={() => null}>
        <lineBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.52}
          depthWrite={false}
        />
      </lineSegments>

      {/* Overlay de Hover (leve, sem reconstruir a malha) */}
      <CellHighlight
        h3Index={hoveredH3 && hoveredH3 !== selectedH3 ? hoveredH3 : null}
        radius={radius + 0.005}
        fillColor="#7dd3fc"
        fillOpacity={0.35}
        borderColor="#e0f2fe"
        borderOpacity={0.95}
      />

      {/* Overlay de Lote Selecionado */}
      <CellHighlight
        h3Index={selectedH3}
        radius={radius + 0.008}
        fillColor="#fbbf24"
        fillOpacity={0.45}
        borderColor="#fef08a"
        borderOpacity={1}
      />
    </group>
  );
}
