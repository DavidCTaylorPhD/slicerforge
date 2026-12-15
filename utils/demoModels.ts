import * as THREE from 'three';

export interface DemoModelOption {
  id: string;
  name: string;
  description: string;
  triangleCount: number;
  recommendedSlices: number;
  createGeometry: () => THREE.BufferGeometry;
}

export const DEMO_MODELS: DemoModelOption[] = [
  {
    id: 'faceted-vase',
    name: 'Architectural Geometric Vase',
    description: 'Faceted spiral vase with dynamic cross-sections, perfect for laser cut stacked cardboard or acrylic.',
    triangleCount: 384,
    recommendedSlices: 18,
    createGeometry: () => {
      const geo = new THREE.CylinderGeometry(18, 32, 95, 12, 16, false);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        // Add subtle architectural twist and waist bulge
        const normY = (v.y + 47.5) / 95; // 0 to 1
        const angle = normY * Math.PI * 0.75;
        const radiusFactor = 1.0 + 0.35 * Math.sin(normY * Math.PI);
        
        const curX = v.x * radiusFactor;
        const curZ = v.z * radiusFactor;
        const rotX = curX * Math.cos(angle) - curZ * Math.sin(angle);
        const rotZ = curX * Math.sin(angle) + curZ * Math.cos(angle);
        
        pos.setXYZ(i, rotX, v.y, rotZ);
      }
      geo.computeVertexNormals();
      geo.center();
      return geo;
    }
  },
  {
    id: 'torus-knot',
    name: 'Torus Knot Sculpture',
    description: 'Interlocking mathematical ribbon with hollow center, showcasing interior holes & nested contours.',
    triangleCount: 2048,
    recommendedSlices: 16,
    createGeometry: () => {
      const geo = new THREE.TorusKnotGeometry(32, 10, 64, 16, 2, 3);
      geo.center();
      return geo;
    }
  }
];
