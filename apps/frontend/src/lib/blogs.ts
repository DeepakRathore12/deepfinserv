import { api } from './api';

export interface BlogListItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  publishedAt: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  ogImage: string | null;
  updatedAt: string;
}

export interface BlogPost extends BlogListItem {
  body: string;
}

export async function listPublishedBlogs(): Promise<BlogListItem[]> {
  try {
    const res = await api<{ data: BlogListItem[] }>('/blogs', { next: { revalidate: 300 } });
    return res.data ?? [];
  } catch {
    return [];
  }
}

export async function getPublishedBlog(slug: string): Promise<BlogPost | null> {
  try {
    const res = await api<{ data: BlogPost }>(`/blogs/${slug}`, { next: { revalidate: 300 } });
    return res.data ?? null;
  } catch {
    return null;
  }
}
