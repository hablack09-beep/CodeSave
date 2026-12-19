import type { Folder, Snippet } from '../types/snippet';

export interface FolderNode {
  folder: Folder;
  children: FolderNode[];
  depth: number;
}

export interface FlattenedFolder {
  folder: Folder;
  depth: number;
  pathLabel: string;
}

/**
 * Construeix un arbre de carpetes i subcarpetes de profunditat il·limitada,
 * tolerant referències orfes o possibles cicles.
 */
export function buildFolderTree(folders: Folder[]): FolderNode[] {
  const byId = new Map<string, Folder>();
  const childrenByParent = new Map<string | null, Folder[]>();

  for (const folder of folders) {
    byId.set(folder.id, folder);
  }

  for (const folder of folders) {
    const parentKey =
      folder.parent_id && byId.has(folder.parent_id) && folder.parent_id !== folder.id
        ? folder.parent_id
        : null;
    const list = childrenByParent.get(parentKey) || [];
    list.push(folder);
    childrenByParent.set(parentKey, list);
  }

  // Ordenació alfabètica natural
  for (const [, list] of childrenByParent) {
    list.sort((a, b) => a.name.localeCompare(b.name, 'ca', { sensitivity: 'base' }));
  }

  const visited = new Set<string>();

  const buildBranch = (parentId: string | null, depth: number): FolderNode[] => {
    const siblings = childrenByParent.get(parentId) || [];
    const nodes: FolderNode[] = [];

    for (const folder of siblings) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      nodes.push({
        folder,
        depth,
        children: buildBranch(folder.id, depth + 1),
      });
    }

    return nodes;
  };

  return buildBranch(null, 0);
}

/**
 * Aplana l'arbre conservant la profunditat i la ruta completa (per a desplegables).
 */
export function flattenFolderTree(nodes: FolderNode[]): FlattenedFolder[] {
  const result: FlattenedFolder[] = [];

  const visit = (items: FolderNode[], ancestors: string[]) => {
    for (const node of items) {
      const nextAncestors = [...ancestors, node.folder.name];
      result.push({
        folder: node.folder,
        depth: node.depth,
        pathLabel: nextAncestors.join(' / '),
      });
      visit(node.children, nextAncestors);
    }
  };

  visit(nodes, []);
  return result;
}

/**
 * Retorna el conjunt que inclou rootId i totes les seves subcarpetes descendents.
 */
export function collectDescendantIds(folders: Folder[], rootId: string): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parent_id) continue;
    const list = childrenMap.get(folder.parent_id) || [];
    list.push(folder.id);
    childrenMap.set(folder.parent_id, list);
  }

  const collected = new Set<string>();
  const stack = [rootId];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (collected.has(current)) continue;
    collected.add(current);
    const children = childrenMap.get(current);
    if (children) {
      for (const childId of children) {
        if (!collected.has(childId)) {
          stack.push(childId);
        }
      }
    }
  }

  return collected;
}

/**
 * Calcula recursivament quines carpetes d'un usuari contenen directament
 * o en alguna subcarpeta almenys un codi marcat com a públic.
 */
export function computeVisibleProfileFolderIds(
  userFolders: Folder[],
  userPublicSnippets: Snippet[]
): Set<string> {
  const folderMap = new Map<string, Folder>();
  for (const folder of userFolders) {
    folderMap.set(folder.id, folder);
  }

  const visible = new Set<string>();

  for (const snippet of userPublicSnippets) {
    let cursor = snippet.folder_id;
    const guard = new Set<string>();

    while (cursor && !guard.has(cursor)) {
      guard.add(cursor);
      const folder = folderMap.get(cursor);
      if (!folder) break;
      visible.add(folder.id);
      cursor = folder.parent_id;
    }
  }

  return visible;
}

/**
 * Retorna la ruta d'una carpeta fins a l'arrel (ex: ['Projectes', 'Web', 'React']).
 */
export function getFolderPath(
  foldersById: Record<string, Folder>,
  folderId: string | null
): Folder[] {
  const path: Folder[] = [];
  const guard = new Set<string>();
  let cursor = folderId;

  while (cursor && !guard.has(cursor)) {
    guard.add(cursor);
    const folder = foldersById[cursor];
    if (!folder) break;
    path.unshift(folder);
    cursor = folder.parent_id;
  }

  return path;
}

/**
 * Compta els snippets totals dins de cada carpeta incloent totes les subcarpetes.
 */
export function computeFolderSubtreeCounts(
  folders: Folder[],
  snippets: Snippet[]
): Record<string, number> {
  const folderMap = new Map<string, Folder>();
  for (const folder of folders) {
    folderMap.set(folder.id, folder);
  }

  const counts: Record<string, number> = {};

  for (const snippet of snippets) {
    let cursor = snippet.folder_id;
    const guard = new Set<string>();

    while (cursor && !guard.has(cursor)) {
      guard.add(cursor);
      const folder = folderMap.get(cursor);
      if (!folder) break;
      counts[folder.id] = (counts[folder.id] || 0) + 1;
      cursor = folder.parent_id;
    }
  }

  return counts;
}
