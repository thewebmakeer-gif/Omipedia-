import {
  Calculator,
  Cpu,
  FlaskConical,
  Globe,
  Landmark,
  Leaf,
  Palette,
  Rocket,
} from 'lucide-react';
import { CategoryId } from '../types';

export function CategoryIcon({
  categoryId,
  className = 'h-4 w-4',
}: {
  categoryId: CategoryId;
  className?: string;
}) {
  switch (categoryId) {
    case 'science':
      return <FlaskConical className={className} />;
    case 'technology':
      return <Cpu className={className} />;
    case 'history':
      return <Landmark className={className} />;
    case 'geography':
      return <Globe className={className} />;
    case 'mathematics':
      return <Calculator className={className} />;
    case 'nature':
      return <Leaf className={className} />;
    case 'space':
      return <Rocket className={className} />;
    case 'culture':
      return <Palette className={className} />;
  }
}
