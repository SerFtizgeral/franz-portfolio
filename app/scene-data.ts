export type SceneObjectId = 'about' | 'projects' | 'pintura' | 'artwork' | 'skills' | 'resume' | 'contact';

export type ScenePoint = readonly [x: number, y: number, z: number];

export type SceneObject = {
  id: SceneObjectId;
  label: string;
  objectName: string;
  desktop: ScenePoint;
  mobile: ScenePoint;
};

export const sceneObjects: SceneObject[] = [
  {
    id: 'about',
    label: 'About me',
    objectName: 'Top bookshelf compartment',
    desktop: [1.15, 3.92, 0.38],
    mobile: [-1.15, 3.14, 0.38],
  },
  {
    id: 'projects',
    label: 'Projects',
    objectName: 'Second bookshelf compartment',
    desktop: [1.15, 2.84, 0.38],
    mobile: [-1.15, 1.96, 0.38],
  },
  {
    id: 'artwork',
    label: 'Artwork',
    objectName: 'Picture frames',
    desktop: [-4.18, 6.3, 0.13],
    mobile: [0.25, 8.55, 0.16],
  },
  {
    id: 'pintura',
    label: 'Pintura',
    objectName: 'Standing photo frame',
    desktop: [3.75, 5.40, 0.15],
    mobile: [0.5, 3.9, 0.15],
  },
  {
    id: 'skills',
    label: 'Skills & tools',
    objectName: 'Books',
    desktop: [2.55, 1.86, 0.38],
    mobile: [-0.32, 2.10, 0.38],
  },
  {
    id: 'resume',
    label: 'Résumé',
    objectName: 'Résumé books',
    desktop: [4.0, 2.28, 0.38],
    mobile: [0.5, 1.83, 0.38],
  },
  {
    id: 'contact',
    label: 'Contact Us',
    objectName: 'Telephone',
    desktop: [5.05, 2.92, 0.21],
    mobile: [1.36, 2.97, 0.21],
  },
];

export function scenePoint(id: SceneObjectId, mobile: boolean): ScenePoint {
  const object = sceneObjects.find((item) => item.id === id);
  return mobile ? object?.mobile ?? [0, 0, 0] : object?.desktop ?? [0, 0, 0];
}
