import type { PostCategory } from '../../features/linkedin/types';
import type { ExtractedPost } from '../post';

export interface CategoryRule {
  id: string;
  category: PostCategory;
  priority: number;
  match(post: ExtractedPost): boolean;
}
