const json = { "Content-Type": "application/json" };

export async function getFeed(n = 30, topicId = "", minDuration = 0, channel = "", exclude = []) {
  const params = new URLSearchParams({ n });
  if (topicId) params.set("topic_id", topicId);
  if (minDuration) params.set("min_duration", minDuration);
  if (channel) params.set("channel", channel);
  if (exclude && exclude.length) params.set("exclude", Array.isArray(exclude) ? exclude.join(",") : exclude);
  const res = await fetch(`/api/feed?${params}`);
  if (!res.ok) throw new Error(`feed failed: ${res.status}`);
  return res.json();
}

export async function getStats() {
  const res = await fetch("/api/stats");
  if (!res.ok) throw new Error(`stats failed: ${res.status}`);
  return res.json();
}

export async function fetchNewVideos(perTopic = 15) {
  const res = await fetch("/api/feed/fetch", { method: "POST", headers: json, body: JSON.stringify({ per_topic: perTopic }) });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  return res.json();
}

export async function getNewToYou(videoLimit = 12, topicLimit = 12) {
  const res = await fetch(`/api/new-to-you?video_limit=${videoLimit}&topic_limit=${topicLimit}`);
  if (!res.ok) throw new Error(`new-to-you failed: ${res.status}`);
  return res.json();
}

export async function getHistory(limit = 24, offset = 0) {
  const res = await fetch(`/api/history?limit=${limit}&offset=${offset}`);
  if (!res.ok) throw new Error(`history failed: ${res.status}`);
  return res.json();
}

export async function vote(videoId, value) {
  const res = await fetch(`/api/videos/${videoId}/vote`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ value }),
  });
  if (!res.ok) throw new Error(`vote failed: ${res.status}`);
  return res.json();
}

export function logClick(videoId, pos) {
  const body = JSON.stringify({ pos });
  try {
    if (navigator.sendBeacon) {
      return navigator.sendBeacon(`/api/videos/${videoId}/click`, new Blob([body], json));
    }
  } catch {
    /* fall through */
  }
  fetch(`/api/videos/${videoId}/click`, { method: "POST", headers: json, body }).catch(() => {});
}

export function thumbFallback(event) {
  event.currentTarget.src = `https://i.ytimg.com/vi/${event.currentTarget.dataset.id}/mqdefault.jpg`;
}

export async function getTopics() {
  const res = await fetch("/api/topics");
  if (!res.ok) throw new Error(`topics failed: ${res.status}`);
  return res.json();
}

export async function createTopic(text, weight = 2) {
  const res = await fetch("/api/topics/new", {
    method: "POST",
    headers: json,
    body: JSON.stringify({ text, weight }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `create failed: ${res.status}`);
  return data;
}

export async function updateTopic(id, patch) {
  const res = await fetch(`/api/topics/${id}`, {
    method: "PATCH",
    headers: json,
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `update failed: ${res.status}`);
  return data;
}

export async function deleteTopic(id) {
  const res = await fetch(`/api/topics/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete failed: ${res.status}`);
  return res.json();
}

export async function getSuggestions(limit = 24, offset = 0) {
  const res = await fetch(`/api/suggestions?status=new&limit=${limit}&offset=${offset}`);
  if (!res.ok) throw new Error(`suggestions failed: ${res.status}`);
  return res.json();
}

export async function refreshSuggestions() {
  const res = await fetch("/api/suggestions/refresh", { method: "POST" });
  if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
  return res.json();
}

export async function suggestionAction(id, action) {
  const res = await fetch(`/api/suggestions/${id}/${action}`, { method: "POST" });
  if (!res.ok) throw new Error(`${action} failed: ${res.status}`);
  return res.json();
}


export async function getPlaylists(limit = 24, offset = 0) {
  const res = await fetch(`/api/playlists?limit=${limit}&offset=${offset}`);
  if (!res.ok) throw new Error(`playlists failed: ${res.status}`);
  return res.json();
}

export async function fetchPlaylists(perTopic = 6) {
  const res = await fetch("/api/playlists/fetch", {
    method: "POST",
    headers: json,
    body: JSON.stringify({ per_topic: perTopic }),
  });
  if (!res.ok) throw new Error(`fetch playlists failed: ${res.status}`);
  return res.json();
}

export async function votePlaylist(playlistId, value) {
  const res = await fetch(`/api/playlists/${playlistId}/vote`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ value }),
  });
  if (!res.ok) throw new Error(`playlist vote failed: ${res.status}`);
  return res.json();
}


export async function getLocalFolders() {
  const res = await fetch("/api/local/folders");
  if (!res.ok) throw new Error(`local folders failed: ${res.status}`);
  return res.json();
}

export async function addLocalFolder(path, recursive = true) {
  const res = await fetch("/api/local/folders/new", {
    method: "POST", headers: json, body: JSON.stringify({ path, recursive }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `add folder failed: ${res.status}`);
  return data;
}

export async function updateLocalFolder(id, patch) {
  const res = await fetch(`/api/local/folders/${id}`, {
    method: "PATCH", headers: json, body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `update folder failed: ${res.status}`);
  return data;
}

export async function deleteLocalFolder(id) {
  const res = await fetch(`/api/local/folders/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete folder failed: ${res.status}`);
  return res.json();
}

export async function scanLocalFolder(id) {
  const res = await fetch(`/api/local/folders/${id}/scan`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `scan failed: ${res.status}`);
  return data;
}

export async function scanAllLocal() {
  const res = await fetch("/api/local/scan", { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `scan failed: ${res.status}`);
  return data;
}

export async function getLocalVideos(limit = 24, offset = 0, folderId = "", q = "", watched = false, subfolder = "") {
  const params = new URLSearchParams({ limit, offset });
  if (folderId) params.set("folder_id", folderId);
  if (subfolder) params.set("subfolder", subfolder);
  if (q) params.set("q", q);
  if (watched) params.set("watched", "1");
  const res = await fetch(`/api/local/videos?${params}`);
  if (!res.ok) throw new Error(`local videos failed: ${res.status}`);
  return res.json();
}

export async function getLocalSubfolders(folderId = "", watched = false) {
  const params = new URLSearchParams();
  if (folderId) params.set("folder_id", folderId);
  if (watched) params.set("watched", "1");
  const res = await fetch(`/api/local/subfolders?${params}`);
  if (!res.ok) throw new Error(`local subfolders failed: ${res.status}`);
  return res.json();
}

export async function watchLocalVideo(id, watched = true) {
  const res = await fetch(`/api/local/videos/${id}/watch`, {
    method: "POST", headers: json, body: JSON.stringify({ watched }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `watch failed: ${res.status}`);
  return data;
}

export async function playLocalVideo(id) {
  const res = await fetch(`/api/local/videos/${id}/play`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `play failed: ${res.status}`);
  return data;
}


export async function getLocalStats(folderId = "") {
  const params = new URLSearchParams();
  if (folderId) params.set("folder_id", folderId);
  const res = await fetch(`/api/local/stats?${params}`);
  if (!res.ok) throw new Error(`local stats failed: ${res.status}`);
  return res.json();
}


export async function revealLocalVideo(id) {
  const res = await fetch(`/api/local/videos/${id}/reveal`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `reveal failed: ${res.status}`);
  return data;
}

export async function getPdfFolders() {
  const res = await fetch("/api/pdfs/folders");
  if (!res.ok) throw new Error(`pdf folders failed: ${res.status}`);
  return res.json();
}
export async function addPdfFolder(path, recursive = true) {
  const res = await fetch("/api/pdfs/folders/new", { method: "POST", headers: json, body: JSON.stringify({ path, recursive }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `add folder failed: ${res.status}`); return data;
}
export async function updatePdfFolder(id, patch) {
  const res = await fetch(`/api/pdfs/folders/${id}`, { method: "PATCH", headers: json, body: JSON.stringify(patch) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `update failed: ${res.status}`); return data;
}
export async function deletePdfFolder(id) {
  const res = await fetch(`/api/pdfs/folders/${id}`, { method: "DELETE" }); if (!res.ok) throw new Error(`delete failed: ${res.status}`); return res.json();
}
export async function scanPdfFolder(id) {
  const res = await fetch(`/api/pdfs/folders/${id}/scan`, { method: "POST" });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `scan failed: ${res.status}`); return data;
}
export async function scanAllPdfs() {
  const res = await fetch("/api/pdfs/scan", { method: "POST" });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `scan failed: ${res.status}`); return data;
}
export async function reorderPdfFolders(ids) {
  const res = await fetch("/api/pdfs/folders/reorder", { method: "POST", headers: json, body: JSON.stringify({ ids }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `reorder failed: ${res.status}`); return data;
}
export async function getPdfDocuments(limit = 24, offset = 0, folderId = "", q = "", watched = false, subfolder = "") {
  const params = new URLSearchParams({ limit, offset });
  if (folderId) params.set("folder_id", folderId); if (subfolder) params.set("subfolder", subfolder); if (q) params.set("q", q); if (watched) params.set("watched", "1");
  const res = await fetch(`/api/pdfs/documents?${params}`); if (!res.ok) throw new Error(`pdfs failed: ${res.status}`); return res.json();
}

export async function getPdfSubfolders(folderId = "", watched = false) {
  const params = new URLSearchParams();
  if (folderId) params.set("folder_id", folderId); if (watched) params.set("watched", "1");
  const res = await fetch(`/api/pdfs/subfolders?${params}`); if (!res.ok) throw new Error(`pdf subfolders failed: ${res.status}`); return res.json();
}
export async function openPdfDocument(id) {
  const res = await fetch(`/api/pdfs/documents/${id}/open`, { method: "POST" });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `open failed: ${res.status}`); return data;
}
export async function watchPdfDocument(id, watched = true) {
  const res = await fetch(`/api/pdfs/documents/${id}/watch`, { method: "POST", headers: json, body: JSON.stringify({ watched }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `watch failed: ${res.status}`); return data;
}
export async function revealPdfDocument(id) {
  const res = await fetch(`/api/pdfs/documents/${id}/reveal`, { method: "POST" });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `reveal failed: ${res.status}`); return data;
}
export async function getPdfStats(folderId = "") {
  const params = new URLSearchParams(); if (folderId) params.set("folder_id", folderId);
  const res = await fetch(`/api/pdfs/stats?${params}`); if (!res.ok) throw new Error(`pdf stats failed: ${res.status}`); return res.json();
}

export async function getSubjects(status = "", filters = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (filters.q) params.set("q", filters.q);
  if (filters.tag) params.set("tag", filters.tag);
  if (filters.exam) params.set("exam", filters.exam);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.sort) params.set("sort", filters.sort);
  const res = await fetch(`/api/subjects?${params}`);
  if (!res.ok) throw new Error(`subjects failed: ${res.status}`);
  return res.json();
}

export async function getSubject(id) {
  const res = await fetch(`/api/subjects/${id}`);
  if (!res.ok) throw new Error(`subject failed: ${res.status}`);
  return res.json();
}

export async function createSubject(body) {
  const res = await fetch("/api/subjects/new", { method: "POST", headers: json, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `create subject failed: ${res.status}`);
  return data;
}

export async function updateSubject(id, patch) {
  const res = await fetch(`/api/subjects/${id}`, { method: "PATCH", headers: json, body: JSON.stringify(patch) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `update subject failed: ${res.status}`);
  return data;
}

export async function deleteSubject(id) {
  const res = await fetch(`/api/subjects/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`delete subject failed: ${res.status}`);
  return res.json();
}

export async function updateLocalVideo(id, patch) {
  const res = await fetch(`/api/local/videos/${id}`, { method: "PATCH", headers: json, body: JSON.stringify(patch) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `update failed: ${res.status}`); return data;
}
export async function updatePdfDocument(id, patch) {
  const res = await fetch(`/api/pdfs/documents/${id}`, { method: "PATCH", headers: json, body: JSON.stringify(patch) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `update failed: ${res.status}`); return data;
}
export async function bulkUpdateSubjects(ids, status) {
  const res = await fetch("/api/subjects/bulk", { method: "POST", headers: json, body: JSON.stringify({ ids, status }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `bulk failed: ${res.status}`); return data;
}
export async function dedupeSubjects(status = "") {
  const res = await fetch("/api/subjects/dedupe", { method: "POST", headers: json, body: JSON.stringify({ status }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `dedupe failed: ${res.status}`); return data;
}
export async function getHealthStatus() {
  const res = await fetch("/api/health-status"); if (!res.ok) throw new Error(`health failed: ${res.status}`); return res.json();
}
export async function searchAll(q) {
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`); if (!res.ok) throw new Error(`search failed: ${res.status}`); return res.json();
}
export async function searchYoutube(q, n = 24) {
  const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}&n=${n}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `youtube search failed: ${res.status}`);
  return data;
}

export async function downloadMedia(url) {
  const res = await fetch("/api/download", { method: "POST", headers: json, body: JSON.stringify({ url }) });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || `download failed: ${res.status}`);
    err.duplicate = !!data.duplicate;
    err.download = data.download;
    throw err;
  }
  return data;
}

export async function getDownloads(limit = 50) {
  const res = await fetch(`/api/downloads?limit=${limit}`);
  if (!res.ok) throw new Error(`downloads failed: ${res.status}`);
  return res.json();
}

export async function downloadAction(id, action) {
  const res = await fetch(`/api/downloads/${id}/${action}`, { method: "POST", headers: json });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `download ${action} failed: ${res.status}`);
  return data;
}

export async function deleteDownload(id) {
  const res = await fetch(`/api/downloads/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `delete download failed: ${res.status}`);
  return data;
}
export async function getMutedChannels() {
  const res = await fetch("/api/muted-channels"); if (!res.ok) throw new Error(`muted failed: ${res.status}`); return res.json();
}
export async function muteChannel(name) {
  const res = await fetch("/api/muted-channels/add", { method: "POST", headers: json, body: JSON.stringify({ name }) });
  if (!res.ok) throw new Error(`mute failed: ${res.status}`); return res.json();
}
export async function unmuteChannel(name) {
  const res = await fetch("/api/muted-channels/remove", { method: "POST", headers: json, body: JSON.stringify({ name }) });
  if (!res.ok) throw new Error(`unmute failed: ${res.status}`); return res.json();
}

export async function getContentLanguages() { const r = await fetch("/api/content-languages"); if(!r.ok) throw new Error("languages failed"); return r.json(); }
export async function createContentLanguage(body) { const r = await fetch("/api/content-languages/new",{method:"POST",headers:json,body:JSON.stringify(body)}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"create failed"); return d; }
export async function updateContentLanguage(id, patch) { const r = await fetch(`/api/content-languages/${id}`,{method:"PATCH",headers:json,body:JSON.stringify(patch)}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"update failed"); return d; }
export async function deleteContentLanguage(id) { const r = await fetch(`/api/content-languages/${id}`,{method:"DELETE"}); if(!r.ok) throw new Error("delete failed"); return r.json(); }
export async function getContentRegions() { const r = await fetch("/api/content-regions"); if(!r.ok) throw new Error("regions failed"); return r.json(); }
export async function createContentRegion(body) { const r = await fetch("/api/content-regions/new",{method:"POST",headers:json,body:JSON.stringify(body)}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"create failed"); return d; }
export async function updateContentRegion(id, patch) { const r = await fetch(`/api/content-regions/${id}`,{method:"PATCH",headers:json,body:JSON.stringify(patch)}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"update failed"); return d; }
export async function deleteContentRegion(id) { const r = await fetch(`/api/content-regions/${id}`,{method:"DELETE"}); if(!r.ok) throw new Error("delete failed"); return r.json(); }
