import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  cellToBoundary,
  cellToLatLng,
  getRes0Cells,
  cellToChildren,
  isPentagon,
} from 'h3-js';
import { latLngToVector3 } from '../utils/geo';

export interface H3PlanetGridProps {
  radius?: number;
  resolution?: number;
  onGridReady?: (totalCells: number) => void;
}

interface BuiltH3Grid {
  fillGeometry: THREE.BufferGeometry;
  lineGeometry: THREE.BufferGeometry;
  faceToH3Index: string[];
  totalCells: number;
}

export function H3PlanetGrid({
  radius = 2.01,
  resolution = 2,
  onGridReady,
}: H3PlanetGridProps) {
  const { fillGeometry, lineGeometry, faceToH3Index, totalCells } =
    useMemo<BuiltH3Grid>(() => {
      const res0Cells = getRes0Cells();
      const cells: string[] = [];

      for (const rootCell of res0Cells) {
        const children = cellToChildren(rootCell, resolution);
        for (const child of children) {
          cells.push(child);
        }
      }

      const fillPositions: number[] = [];
      const fillNormals: number[] = [];
      const fillColors: number[] = [];
      const linePositions: number[] = [];
      const faceMap: string[] = [];

      const hexColor = new THREE.Color('#0ea5e9');
      const pentagonColor = new THREE.Color('#38bdf8');
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();
      const cross = new THREE.Vector3();

      for (const h3Index of cells) {
        const [centerLat, centerLng] = cellToLatLng(h3Index);
        const center = latLngToVector3(centerLat, centerLng, radius);
        const boundary = cellToBoundary(h3Index);
        const vertices = boundary.map(([lat, lng]) =>
          latLngToVector3(lat, lng, radius),
        );

        const cellColor = isPentagon(h3Index) ? pentagonColor : hexColor;
        const count = vertices.length;

        for (let i = 0; i < count; i++) {
          const p1 = vertices[i];
          const p2 = vertices[(i + 1) % count];

          // Bordas da célula (LineSegments)
          linePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);

          // Garante orientação externa da face (winding counter-clockwise)
          vA.subVectors(p1, center);
          vB.subVectors(p2, center);
          cross.crossVectors(vA, vB);

          const first = cross.dot(center) >= 0 ? p1 : p2;
          const second = cross.dot(center) >= 0 ? p2 : p1;

          // Triângulo: center -> first -> second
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
            cellColor.r,
            cellColor.g,
            cellColor.b,
            cellColor.r,
            cellColor.g,
            cellColor.b,
            cellColor.r,
            cellColor.g,
            cellColor.b,
          );

          faceMap.push(h3Index);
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

      return {
        fillGeometry: mergedFill,
        lineGeometry: mergedLines,
        faceToH3Index: faceMap,
        totalCells: cells.length,
      };
    }, [radius, resolution]);

  useEffect(() => {
    onGridReady?.(totalCells);
  }, [onGridReady, totalCells]);

  useEffect(() => {
    return () => {
      fillGeometry.dispose();
      lineGeometry.dispose();
    };
  }, [fillGeometry, lineGeometry]);

  return (
    <group userData={{ faceToH3Index }}>
      <mesh geometry={fillGeometry} userData={{ faceToH3Index }}>
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.14}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      <lineSegments geometry={lineGeometry}>
        <lineBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      </lineSegments>
    </group>
  );
}
