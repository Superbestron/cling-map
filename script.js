const accountDomain = 'gmail.com'; // usernames become <username>@gmail.com Supabase accounts
// These are safe to publish: the Google key must be restricted to this site's
// URLs in Google Cloud Console, and the Supabase publishable key only grants
// what the row-level security policies allow. (already restrited to this site)
const embeddedConfig = {
  googleKey: 'AIzaSyCZbQraDRa3uCIFYQpq-LH-KLrnk1lG-WE',
  supabaseUrl: 'https://gscjbyhteaptrpauupvp.supabase.co',
  supabaseKey: 'sb_publishable_jpOrR9IuAaZBU6KrhpiGzQ__IC-SvQG',
};
const singapore = { lat: 1.3521, lng: 103.8198 };
const samplePlaces = [
  { id: '1', name: 'Lau Pa Sat', category: 'Food', status: 'visited', lat: 1.2809, lng: 103.8504, note: 'Satay date under the lights.' },
  { id: '2', name: 'MacRitchie Reservoir', category: 'Nature', status: 'visited', lat: 1.3432, lng: 103.8233, note: 'Our first tree-top walk.' },
  { id: '3', name: 'Haji Lane', category: 'Culture', status: 'visited', lat: 1.3007, lng: 103.8592, note: 'Found the prettiest little shops.' },
  { id: '4', name: 'Sungei Buloh Wetland Reserve', category: 'Nature', status: 'wishlist', lat: 1.4499, lng: 103.7313, note: 'Early morning date?' },
  { id: '5', name: 'The Projector', category: 'Activity', status: 'wishlist', lat: 1.3015, lng: 103.8543, note: 'Pick a strange movie together.' },
];
const icons = { Food: '✦', Nature: '⌁', Activity: '◌', Culture: '◈', Travel: '✈', Other: '•' };
const baseCategories = ['Food', 'Nature', 'Activity', 'Culture', 'Travel', 'Other'];
const $ = (selector) => document.querySelector(selector);
const stored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const escapeHtml = (value) => String(value || '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
let places = [];
let activeFilter = 'all';
let activeCategory = null;
let currentUser = null;
let supabaseClient = null;
let placeResults = [];
let placeSearchTimer = null;
let searchSequence = 0;
let highlightedIndex = -1;
let pinPlaced = false;
let map = null;
let infoWindow = null;
let AdvancedMarkerElement = null;
let AutocompleteSuggestion = null;
let AutocompleteSessionToken = null;
let sessionToken = null;
let mapMarkers = [];
let miniMap = null;
let miniMarker = null;
let selectedPhoto = '';
let selectedAddress = '';
let editingId = null;

const supabaseConfig = stored('friends-site-supabase') || (embeddedConfig.supabaseUrl ? { url: embeddedConfig.supabaseUrl, key: embeddedConfig.supabaseKey } : null);
function hasSupabase() { return Boolean(supabaseConfig); }
function markerContent(place) {
  const element = document.createElement('div');
  element.className = `place-marker marker-${place.status}`;
  element.innerHTML = `<span>${icons[place.category] || '•'}</span>`;
  return element;
}
function lastChanged(place) { return place.updated_at || place.created_at || null; }
function isEdited(place) {
  if (!place.updated_at || !place.created_at) return false;
  return new Date(place.updated_at).getTime() > new Date(place.created_at).getTime();
}
function timeAgo(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  const min = 60000, hour = 60 * min, day = 24 * hour;
  if (diff < 45000) return 'just now';
  if (diff < hour) { const n = Math.max(1, Math.floor(diff / min)); return `${n} min ago`; }
  if (diff < day) { const n = Math.floor(diff / hour); return `${n} hr${n > 1 ? 's' : ''} ago`; }
  if (diff < 7 * day) { const n = Math.floor(diff / day); return `${n} day${n > 1 ? 's' : ''} ago`; }
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
function placeCard(place) {
  const stamp = lastChanged(place);
  const changed = stamp ? ` · ${isEdited(place) ? 'edited' : 'added'} ${timeAgo(stamp)}` : '';
  return `<article class="place-card ${place.status}" data-id="${place.id}"><span class="place-icon">${place.photo ? `<img src="${escapeHtml(place.photo)}" alt="" loading="lazy" />` : icons[place.category] || '•'}</span><div><div class="place-name">${escapeHtml(place.name)}</div><div class="place-meta">${escapeHtml(place.category)} · ${place.status === 'visited' ? 'Been here' : 'Want to go'}${changed}</div></div><span class="place-status"><button class="card-edit" type="button" data-edit-id="${place.id}" title="Edit place" aria-label="Edit place">✎</button><i class="dot ${place.status}"></i></span>${place.note ? `<p class="place-note">${escapeHtml(place.note)}</p>` : ''}</article>`;
}
function markSeen() { try { localStorage.setItem('friends-site-last-seen', new Date().toISOString()); } catch {} }
function seenTime() { const s = localStorage.getItem('friends-site-last-seen'); return s ? new Date(s).getTime() : 0; }
function unseenCount() { const t = seenTime(); return places.filter((place) => { const c = lastChanged(place); return c && new Date(c).getTime() > t; }).length; }
function renderBell() {
  const bell = $('#notif-button');
  if (!bell) return;
  if (places.length && !localStorage.getItem('friends-site-last-seen')) markSeen();
  const n = unseenCount();
  bell.classList.toggle('has-unseen', n > 0);
  bell.dataset.count = n > 9 ? '9+' : String(n);
}
function dayBucket(iso) {
  const t = new Date(iso).getTime();
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startToday) return 'Today';
  if (t >= startToday - 86400000) return 'Yesterday';
  if (t >= startToday - 7 * 86400000) return 'Earlier this week';
  return 'Older';
}
function renderNotifications() {
  const t = seenTime();
  const feed = places.filter((place) => lastChanged(place)).sort((a, b) => new Date(lastChanged(b)).getTime() - new Date(lastChanged(a)).getTime()).slice(0, 40);
  if (!feed.length) { $('#notif-list').innerHTML = '<p class="empty">No changes yet.<br />Added and edited places will show up here.</p>'; return; }
  let html = '';
  let currentBucket = null;
  feed.forEach((place) => {
    const stamp = lastChanged(place);
    const bucket = dayBucket(stamp);
    if (bucket !== currentBucket) { currentBucket = bucket; html += `<p class="notif-group">${bucket}</p>`; }
    const isNew = new Date(stamp).getTime() > t;
    html += `<button class="notif-row${isNew ? ' unseen' : ''}" type="button" data-focus-id="${place.id}"><span class="notif-icon">${icons[place.category] || '•'}</span><span class="notif-body"><span class="notif-name">${escapeHtml(place.name)}</span><span class="notif-meta">${isEdited(place) ? 'Edited' : 'Added'} · ${timeAgo(stamp)}</span></span>${isNew ? '<span class="notif-dot"></span>' : ''}</button>`;
  });
  $('#notif-list').innerHTML = html;
}
function renderCategoryChips() {
  const counts = new Map();
  places.forEach((place) => counts.set(place.category, (counts.get(place.category) || 0) + 1));
  if (activeCategory && !counts.has(activeCategory)) activeCategory = null;
  const order = (category) => { const index = baseCategories.indexOf(category); return index === -1 ? 99 : index; };
  const categories = [...counts.keys()].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  $('#category-filters').innerHTML = categories.map((category) => `<button class="category-chip${category === activeCategory ? ' active' : ''}" type="button" data-category="${escapeHtml(category)}">${icons[category] || '•'} ${escapeHtml(category)} <span>${counts.get(category)}</span></button>`).join('');
}
function render() {
  renderCategoryChips();
  const term = $('#search').value.trim().toLowerCase();
  const visible = places.filter((place) => (activeFilter === 'all' || place.status === activeFilter) && (!activeCategory || place.category === activeCategory) && `${place.name} ${place.category} ${place.note}`.toLowerCase().includes(term));
  mapMarkers.forEach((item) => { item.map = null; });
  mapMarkers = [];
  if (map) visible.forEach((place) => {
    const item = new AdvancedMarkerElement({ map, position: { lat: place.lat, lng: place.lng }, content: markerContent(place) });
    item.addListener('gmp-click', () => {
      infoWindow.setContent(`${place.photo ? `<img class="popup-photo" src="${escapeHtml(place.photo)}" alt="" />` : ''}<p class="popup-name">${escapeHtml(place.name)}</p><p class="popup-meta">${escapeHtml(place.category)} · ${place.status === 'visited' ? 'Been here' : 'Want to go'}</p>${place.address ? `<p class="popup-meta">${escapeHtml(place.address)}</p>` : ''}${place.note ? `<p class="popup-note">${escapeHtml(place.note)}</p>` : ''}<button class="popup-edit" type="button" data-edit-id="${place.id}">Edit place</button>`);
      infoWindow.open({ anchor: item, map });
    });
    mapMarkers.push(item);
  });
  $('#places-list').innerHTML = visible.length ? visible.map(placeCard).join('') : (term ? `<p class="empty">Nothing called “${escapeHtml($('#search').value.trim())}” on your map yet.</p><button class="empty-add" type="button" data-add-query>＋ Find and add “${escapeHtml($('#search').value.trim())}”</button>` : '<p class="empty">No places here yet.<br />Add your next little adventure.</p>');
  const visited = places.filter((place) => place.status === 'visited').length;
  $('#visited-count').textContent = visited; $('#wishlist-count').textContent = places.length - visited; $('#countries-count').textContent = places.length ? 1 : 0; $('#all-count').textContent = places.length; $('#been-count').textContent = visited; $('#want-count').textContent = places.length - visited;
  renderBell();
}
async function loadPlaces() {
  if (!hasSupabase()) { places = stored('friends-site-places') || samplePlaces; localStorage.setItem('friends-site-places', JSON.stringify(places)); $('#setup-button').textContent = 'Set up sharing'; render(); return; }
  const { data: { session } } = await supabaseClient.auth.getSession(); currentUser = session?.user || null;
  if (!currentUser) { $('#connection-state').textContent = 'Shared map · sign in to see places'; $('#setup-button').textContent = 'Sign in'; if (!$('#auth-dialog').open) $('#auth-dialog').showModal(); return; }
  const { data, error } = await supabaseClient.from('places').select('*').order('created_at', { ascending: false });
  if (error) { alert(`Could not load shared places: ${error.message}`); return; }
  places = data; $('#connection-state').textContent = `Shared map · signed in as ${(currentUser.email || '').split('@')[0]}`; $('#setup-button').textContent = 'Sign out'; render();
}
async function savePlace(place) {
  if (hasSupabase()) { const { data, error } = await supabaseClient.from('places').insert(place).select().single(); if (error) return alert(`Could not save place: ${error.message}`); places.unshift(data); }
  else { const now = new Date().toISOString(); places.unshift({ ...place, id: crypto.randomUUID(), created_at: now, updated_at: now }); localStorage.setItem('friends-site-places', JSON.stringify(places)); }
  markSeen();
  render();
}
async function updatePlace(id, patch) {
  if (hasSupabase()) {
    const { data, error } = await supabaseClient.from('places').update(patch).eq('id', id).select().single();
    if (error) return alert(`Could not update place: ${error.message}`);
    places = places.map((item) => (String(item.id) === String(id) ? data : item));
  } else {
    const stamped = { ...patch, updated_at: new Date().toISOString() };
    places = places.map((item) => (String(item.id) === String(id) ? { ...item, ...stamped } : item));
    localStorage.setItem('friends-site-places', JSON.stringify(places));
  }
  markSeen();
  render();
}
async function deletePlace(id) {
  if (hasSupabase()) {
    const { error } = await supabaseClient.from('places').delete().eq('id', id);
    if (error) return alert(`Could not delete place: ${error.message}`);
  }
  places = places.filter((item) => String(item.id) !== String(id));
  if (!hasSupabase()) localStorage.setItem('friends-site-places', JSON.stringify(places));
  render();
}
function categoryFromTypes(types = []) {
  const joined = types.join(' ');
  if (/restaurant|cafe|coffee|bakery|bar|food|meal|dessert|ice_cream/.test(joined)) return 'Food';
  if (/park|natural|garden|beach|campground|hiking|national/.test(joined)) return 'Nature';
  if (/museum|art_gallery|place_of_worship|tourist_attraction|historical|cultural|landmark|library/.test(joined)) return 'Culture';
  if (/gym|bowling|movie|amusement|zoo|aquarium|stadium|spa|sports|playground|karaoke|night_club/.test(joined)) return 'Activity';
  if (/lodging|hotel|resort|airport|train_station|transit|travel/.test(joined)) return 'Travel';
  return null;
}
function closeSuggestions() {
  placeResults = [];
  highlightedIndex = -1;
  $('#place-suggestions').innerHTML = '';
}
function renderPlaceSuggestions() {
  $('#place-suggestions').innerHTML = placeResults.map((result, index) => `<button class="place-suggestion${index === highlightedIndex ? ' highlighted' : ''}" type="button" data-result-index="${index}" role="option"><strong>${escapeHtml(result.name)}</strong><span>${escapeHtml(result.description)}</span></button>`).join('');
  const active = $('.place-suggestion.highlighted');
  if (active) active.scrollIntoView({ block: 'nearest' });
}
async function findPlaces(query) {
  if (!AutocompleteSuggestion) return;
  const sequence = ++searchSequence;
  $('#place-suggestions').innerHTML = '<p class="search-status">Searching…</p>';
  try {
    if (!sessionToken) sessionToken = new AutocompleteSessionToken();
    const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: query, sessionToken, locationBias: map.getBounds() || undefined });
    if (sequence !== searchSequence) return;
    placeResults = suggestions.filter((suggestion) => suggestion.placePrediction).map((suggestion) => {
      const prediction = suggestion.placePrediction;
      return { prediction, name: prediction.mainText ? prediction.mainText.text : prediction.text.text, description: prediction.secondaryText ? prediction.secondaryText.text : '' };
    }).slice(0, 8);
    highlightedIndex = -1;
    if (!placeResults.length) { $('#place-suggestions').innerHTML = `<button class="place-suggestion add-custom" type="button" data-add-custom><strong>＋ Add “${escapeHtml(query)}” as a new place</strong><span>Google doesn’t know it (yet) — drop a pin and drag it to the right spot.</span></button>`; return; }
    renderPlaceSuggestions();
  } catch {
    if (sequence !== searchSequence) return;
    placeResults = [];
    $('#place-suggestions').innerHTML = '<p class="search-status">Search failed — make sure “Places API (New)” is enabled for your Google key.</p>';
  }
}
function showPinPreview(lat, lng, zoom = 16) {
  $('#map-preview').hidden = false;
  if (!miniMap) {
    miniMap = new google.maps.Map($('#map-preview'), { center: { lat, lng }, zoom, mapId: 'DEMO_MAP_ID', disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false });
    miniMarker = new AdvancedMarkerElement({ map: miniMap, position: { lat, lng }, gmpDraggable: true });
    miniMarker.addListener('dragend', (event) => {
      const form = $('#place-form');
      form.elements.lat.value = event.latLng.lat().toFixed(6);
      form.elements.lng.value = event.latLng.lng().toFixed(6);
    });
  }
  miniMarker.position = { lat, lng };
  miniMap.setCenter({ lat, lng });
  miniMap.setZoom(zoom);
  pinPlaced = true;
  $('#place-hint').textContent = 'Drag the pin if it needs a nudge.';
}
function showPlaceDetails(place) {
  const photos = (place.photos || []).slice(0, 3).map((photo) => { try { return photo.getURI({ maxWidth: 640 }); } catch { return null; } }).filter(Boolean);
  selectedPhoto = photos[0] || '';
  selectedAddress = place.formattedAddress || '';
  $('#place-photos').innerHTML = photos.map((uri) => `<img src="${escapeHtml(uri)}" alt="" loading="lazy" />`).join('');
  $('#place-photos').hidden = !photos.length;
  const rating = place.rating ? `★ ${place.rating}${place.userRatingCount ? ` (${place.userRatingCount.toLocaleString()})` : ''}` : '';
  const summary = [rating, selectedAddress].filter(Boolean).join(' · ');
  $('#place-summary').textContent = summary;
  $('#place-summary').hidden = !summary;
}
async function choosePlace(index) {
  const result = placeResults[index];
  if (!result) return;
  closeSuggestions();
  $('#place-hint').textContent = 'Fetching place details…';
  try {
    const place = result.prediction.toPlace();
    await place.fetchFields({ fields: ['location', 'displayName', 'types', 'photos', 'rating', 'userRatingCount', 'formattedAddress'] });
    sessionToken = null;
    const lat = place.location.lat();
    const lng = place.location.lng();
    const name = place.displayName || result.name;
    const form = $('#place-form');
    $('#place-search').value = name;
    form.elements.name.value = name;
    form.elements.lat.value = lat;
    form.elements.lng.value = lng;
    const category = categoryFromTypes(place.types || []);
    if (category) { form.elements.category.value = category; form.elements.customCategory.hidden = true; form.elements.customCategory.value = ''; }
    showPlaceDetails(place);
    showPinPreview(lat, lng);
  } catch {
    $('#place-hint').textContent = 'Could not fetch that place — try another result.';
  }
}
function refreshCategoryOptions() {
  const select = $('#place-form').elements.category;
  const custom = [...new Set(places.map((place) => place.category))].filter((category) => category && !baseCategories.includes(category)).sort();
  select.innerHTML = [...baseCategories, ...custom].map((category) => `<option>${escapeHtml(category)}</option>`).join('') + '<option value="__custom__">Custom…</option>';
}
function resetPlaceDialog() {
  const form = $('#place-form');
  form.reset();
  refreshCategoryOptions();
  form.elements.customCategory.hidden = true;
  form.elements.customCategory.value = '';
  closeSuggestions();
  sessionToken = null;
  pinPlaced = false;
  editingId = null;
  selectedPhoto = '';
  selectedAddress = '';
  $('#place-photos').hidden = true;
  $('#place-photos').innerHTML = '';
  $('#place-summary').hidden = true;
  $('#map-preview').hidden = true;
  $('#dialog-eyebrow').textContent = 'NEW MEMORY';
  $('#dialog-heading').textContent = 'Add a place';
  $('#place-form .save-button').textContent = 'Save place';
  const deleteButton = $('#delete-place');
  deleteButton.hidden = true;
  deleteButton.textContent = 'Delete';
  delete deleteButton.dataset.confirm;
}
function openEditDialog(place) {
  if (!map) { $('#google-dialog').showModal(); return; }
  if (hasSupabase() && !currentUser) { $('#auth-dialog').showModal(); return; }
  resetPlaceDialog();
  const form = $('#place-form');
  editingId = place.id;
  selectedPhoto = place.photo || '';
  selectedAddress = place.address || '';
  $('#place-search').value = place.name;
  form.elements.name.value = place.name;
  form.elements.lat.value = place.lat;
  form.elements.lng.value = place.lng;
  form.elements.category.value = place.category;
  form.elements.status.value = place.status;
  form.elements.note.value = place.note || '';
  $('#place-photos').innerHTML = selectedPhoto ? `<img src="${escapeHtml(selectedPhoto)}" alt="" />` : '';
  $('#place-photos').hidden = !selectedPhoto;
  $('#place-summary').textContent = selectedAddress;
  $('#place-summary').hidden = !selectedAddress;
  $('#dialog-eyebrow').textContent = 'EDIT MEMORY';
  $('#dialog-heading').textContent = 'Edit place';
  $('#place-form .save-button').textContent = 'Save changes';
  $('#delete-place').hidden = false;
  $('#place-dialog').showModal();
  showPinPreview(place.lat, place.lng);
  $('#place-hint').textContent = 'Change anything — or search to move it somewhere else.';
}
function openPlaceDialog(point) {
  if (!map) { $('#google-dialog').showModal(); return; }
  if (hasSupabase() && !currentUser) { $('#auth-dialog').showModal(); return; }
  resetPlaceDialog();
  const form = $('#place-form');
  $('#place-dialog').showModal();
  if (point) {
    form.elements.lat.value = point.lat.toFixed(6);
    form.elements.lng.value = point.lng.toFixed(6);
    showPinPreview(point.lat, point.lng);
    $('#place-hint').textContent = 'Pin placed — search for the place, or just type any name.';
  } else {
    $('#place-hint').textContent = 'Start typing and pick a suggestion — the pin lands automatically.';
  }
  $('#place-search').focus();
}

function startAddFlow(query) {
  openPlaceDialog();
  if (!$('#place-dialog').open) return;
  $('#place-search').value = query;
  findPlaces(query);
}
$('#add-place').addEventListener('click', () => openPlaceDialog());
$('#place-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const name = form.get('name').trim() || (pinPlaced ? $('#place-search').value.trim() : '');
  if (!name) {
    $('#place-hint').textContent = 'Pick one of the suggestions so we know where to drop the pin.';
    $('#place-search').focus();
    return;
  }
  let category = form.get('category');
  if (category === '__custom__') {
    category = form.get('customCategory').trim();
    if (!category) {
      $('#place-hint').textContent = 'Give your custom category a name first.';
      event.currentTarget.elements.customCategory.focus();
      return;
    }
  }
  const payload = { name, category, status: form.get('status'), lat: Number(form.get('lat')), lng: Number(form.get('lng')), note: form.get('note').trim(), photo: selectedPhoto, address: selectedAddress };
  if (editingId) await updatePlace(editingId, payload);
  else await savePlace(payload);
  $('#place-dialog').close();
});
$('#delete-place').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (button.dataset.confirm !== '1') { button.dataset.confirm = '1'; button.textContent = 'Really delete?'; return; }
  await deletePlace(editingId);
  $('#place-dialog').close();
});
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-edit-id]');
  if (!trigger) return;
  const place = places.find((item) => String(item.id) === trigger.dataset.editId);
  if (place) { if (infoWindow) infoWindow.close(); openEditDialog(place); }
});
$('#place-form [name="category"]').addEventListener('change', (event) => {
  const isCustom = event.target.value === '__custom__';
  const input = $('#place-form').elements.customCategory;
  input.hidden = !isCustom;
  if (isCustom) input.focus();
  else input.value = '';
});
$('#place-search').addEventListener('input', (event) => {
  clearTimeout(placeSearchTimer);
  $('#place-form [name="name"]').value = '';
  selectedPhoto = '';
  selectedAddress = '';
  $('#place-photos').hidden = true;
  $('#place-summary').hidden = true;
  closeSuggestions();
  const query = event.target.value.trim();
  if (query.length < 2) { searchSequence++; return; }
  placeSearchTimer = setTimeout(() => findPlaces(query), 300);
});
$('#place-search').addEventListener('keydown', (event) => {
  if (!placeResults.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    highlightedIndex = (highlightedIndex + step + placeResults.length) % placeResults.length;
    renderPlaceSuggestions();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    choosePlace(highlightedIndex >= 0 ? highlightedIndex : 0);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeSuggestions();
  }
});
$('#place-suggestions').addEventListener('click', (event) => {
  if (event.target.closest('[data-add-custom]')) {
    const form = $('#place-form');
    const name = $('#place-search').value.trim();
    form.elements.name.value = name;
    if (!pinPlaced && map) {
      const center = map.getCenter();
      form.elements.lat.value = center.lat().toFixed(6);
      form.elements.lng.value = center.lng().toFixed(6);
    }
    closeSuggestions();
    showPinPreview(Number(form.elements.lat.value), Number(form.elements.lng.value), 14);
    $('#place-hint').textContent = `Drag the pin to exactly where “${name}” is.`;
    return;
  }
  const button = event.target.closest('[data-result-index]');
  if (button) choosePlace(Number(button.dataset.resultIndex));
});
$('#search').addEventListener('input', render);
$('#category-filters').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-category]');
  if (!chip) return;
  activeCategory = activeCategory === chip.dataset.category ? null : chip.dataset.category;
  render();
});
document.querySelectorAll('.filter').forEach((button) => button.addEventListener('click', () => { activeFilter = button.dataset.filter; document.querySelectorAll('.filter').forEach((item) => item.classList.toggle('active', item === button)); render(); }));
$('#places-list').addEventListener('click', (event) => { if (event.target.closest('[data-add-query]')) { startAddFlow($('#search').value.trim()); return; } if (event.target.closest('[data-edit-id]')) return; const card = event.target.closest('.place-card'); const place = card && places.find((item) => String(item.id) === card.dataset.id); if (place && map) { map.setCenter({ lat: place.lat, lng: place.lng }); map.setZoom(16); if (isMobileView()) setMapView(true); } });
$('#locate-me').addEventListener('click', () => { if (map) { map.setCenter(singapore); map.setZoom(12); } });
$('#notif-button').addEventListener('click', () => {
  const dialog = $('#notif-dialog');
  if (dialog.open) { dialog.close(); return; }
  renderNotifications(); markSeen(); renderBell(); dialog.showModal();
});
$('#notif-dialog').addEventListener('click', (event) => { if (event.target === event.currentTarget) event.currentTarget.close(); });
$('#notif-list').addEventListener('click', (event) => {
  const row = event.target.closest('[data-focus-id]');
  if (!row) return;
  const place = places.find((item) => String(item.id) === row.dataset.focusId);
  $('#notif-dialog').close();
  if (place && map) { map.setCenter({ lat: place.lat, lng: place.lng }); map.setZoom(16); if (isMobileView()) setMapView(true); }
});
function isMobileView() { return window.matchMedia('(max-width: 720px)').matches; }
function setMapView(showMap) {
  document.querySelector('.app-shell').classList.toggle('show-map', showMap);
  document.querySelectorAll('.view-toggle button').forEach((button) => button.classList.toggle('active', (button.dataset.view === 'map') === showMap));
  if (showMap && map) { const center = map.getCenter(); if (google.maps.event) google.maps.event.trigger(map, 'resize'); if (center) map.setCenter(center); }
}
document.querySelector('.view-toggle').addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  if (button) setMapView(button.dataset.view === 'map');
});
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
$('#setup-button').addEventListener('click', async () => { if (!hasSupabase()) return $('#setup-dialog').showModal(); if (!currentUser) return $('#auth-dialog').showModal(); await supabaseClient.auth.signOut(); currentUser = null; loadPlaces(); });
$('#setup-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const config = { url: form.get('url').trim(), key: form.get('key').trim() }; localStorage.setItem('friends-site-supabase', JSON.stringify(config)); supabaseClient = window.supabase.createClient(config.url, config.key); $('#setup-dialog').close(); loadPlaces(); });
$('#auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const username = data.get('username').trim().toLowerCase();
  const password = data.get('password');
  const button = form.querySelector('.save-button');
  const status = $('#auth-status');
  button.disabled = true;
  button.textContent = 'Signing in…';
  status.hidden = true;

  const { error } = await supabaseClient.auth.signInWithPassword({ email: `${username}@${accountDomain}`, password });
  button.disabled = false;
  if (error) {
    button.textContent = 'Open our map';
    status.hidden = false;
    status.className = 'form-hint auth-error';
    status.textContent = error.message === 'Invalid login credentials' ? 'Wrong username or password — try again.' : `Could not sign in: ${error.message}`;
    return;
  }

  form.reset();
  button.textContent = 'Open our map';
  $('#auth-dialog').close();
  loadPlaces();
});
$('#google-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const key = new FormData(event.currentTarget).get('key').trim();
  if (!key) return;
  localStorage.setItem('friends-site-google-key', key);
  window.location.reload();
});

window.initGoogleMaps = async () => {
  const { Map, InfoWindow } = await google.maps.importLibrary('maps');
  const { ControlPosition } = await google.maps.importLibrary('core');
  ({ AdvancedMarkerElement } = await google.maps.importLibrary('marker'));
  ({ AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places'));
  map = new Map($('#map'), { center: singapore, zoom: 12, mapId: 'DEMO_MAP_ID', clickableIcons: false, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, zoomControl: true, zoomControlOptions: { position: ControlPosition.RIGHT_TOP } });
  infoWindow = new InfoWindow();
  map.addListener('click', (event) => openPlaceDialog({ lat: event.latLng.lat(), lng: event.latLng.lng() }));
  render();
};
window.gm_authFailure = () => {
  localStorage.removeItem('friends-site-google-key');
  $('#google-hint').textContent = 'Google rejected that key. Check it was copied fully and that “Maps JavaScript API” is enabled, then try again.';
  if (!$('#google-dialog').open) $('#google-dialog').showModal();
};
const googleKey = localStorage.getItem('friends-site-google-key') || embeddedConfig.googleKey;
if (googleKey) {
  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleKey)}&v=weekly&libraries=marker,places&loading=async&callback=initGoogleMaps`;
  script.onerror = () => { $('#connection-state').textContent = 'Could not load Google Maps — check your connection'; };
  document.head.append(script);
} else {
  $('#google-dialog').showModal();
}

if (supabaseConfig) {
  supabaseClient = window.supabase.createClient(supabaseConfig.url, supabaseConfig.key);
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    if (currentUser) {
      if (window.location.hash.includes('access_token=')) window.history.replaceState({}, document.title, window.location.pathname);
      $('#auth-dialog').close();
      loadPlaces();
    }
  });
}
loadPlaces();
