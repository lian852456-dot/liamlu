/*
 * Small, callback-only shop UI for the isolated city candidate.
 *
 * This module deliberately owns no network/auth/economy state.  The host must
 * provide server-verified callbacks and feed each fresh bootstrap back through
 * controller.setState().  In particular, personalGold is fail-closed unless
 * both a trusted identity and a trusted source are present.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CityShops = api;
})(typeof window === 'undefined' ? null : window, function (root) {
  'use strict';

  const SHOP_DEFINITIONS = Object.freeze([
    { id: 'fashion', title: '服飾店', categories: ['hair', 'outfit'] },
    { id: 'lifestyle', title: '生活選物', categories: ['supplies', 'furniture'] },
    { id: 'pet', title: '寵物店', categories: ['pet', 'petAccessory'] },
    { id: 'scooter', title: '機車行', categories: ['car'], vehicle: 'scooter' },
    { id: 'cars', title: '汽車展示間', categories: ['car'], vehicle: 'cars' },
    { id: 'homes', title: '房屋展示間', categories: ['home'] }
  ].map(Object.freeze));
  const SHOP_BY_ID = Object.freeze(Object.fromEntries(SHOP_DEFINITIONS.map(item => [item.id, item])));
  const asObject = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const stateFrom = value => asObject(value);
  const inventoryRows = state => Array.isArray(stateFrom(state).inventory) ? stateFrom(state).inventory : [];
  const itemIdOf = row => row?.item_id ?? row?.itemId ?? null;
  const inventoryIdOf = row => row?.id ?? row?.inventoryId ?? null;
  const owned = (state, itemId) => inventoryRows(state).some(row => itemIdOf(row) === itemId);
  const inventoryIdFor = (state, itemId) => {
    const row = inventoryRows(state).find(value => itemIdOf(value) === itemId);
    return inventoryIdOf(row);
  };
  const profileOf = state => asObject(stateFrom(state).profile);
  const petOf = state => asObject(stateFrom(state).petCompanion);
  const catalogOf = state => Array.isArray(stateFrom(state).catalog) ? stateFrom(state).catalog : [];
  const petVariant = (state, item, selected) => {
    const choices = Array.isArray(item?.variants) ? item.variants : [];
    if (!choices.length) return null;
    const companion = petOf(state);
    const stored = inventoryRows(state).find(row => itemIdOf(row) === item.id)?.variant;
    const current = stored || (companion.itemId === item.id && typeof companion.variant === 'string' ? companion.variant : null);
    const value = owned(state, item.id) ? (current || choices[0]?.id) : (selected || current || choices[0]?.id);
    return choices.some(choice => choice?.id === value) ? value : choices[0]?.id;
  };

  // A client supplied number is never enough to enable a formal-gold purchase.
  function trustedPersonalGold(state) {
    const source = asObject(stateFrom(state).personalGold);
    const identity = source.identity ?? source.identityId ?? source.employeeId ?? source.subject;
    const sourceId = source.source ?? source.sourceId ?? source.receipt ?? source.authoritativeReceipt;
    return source.trusted === true && typeof identity === 'string' && identity.trim() !== '' &&
      typeof sourceId === 'string' && sourceId.trim() !== '';
  }

  function itemBelongsToShop(item, shop) {
    if (!item || !shop || !shop.categories.includes(item.category)) return false;
    if (shop.vehicle === 'scooter') return item.category === 'car' && (item.style === 'scooter' || /^scooter(?:-|$)/.test(item.id || ''));
    if (shop.vehicle === 'cars') return item.category === 'car' && item.style !== 'scooter' && !/^scooter(?:-|$)/.test(item.id || '');
    return true;
  }

  function itemsForShop(state, shopId) {
    const shop = SHOP_BY_ID[shopId] || SHOP_BY_ID.pet;
    return catalogOf(state).filter(item => itemBelongsToShop(item, shop));
  }

  function priceFor(item) {
    if (item?.priceStatus === 'pending') return '價格待訂';
    if (item?.currency === 'personalGold') return Number.isFinite(Number(item.gold)) && Number(item.gold) > 0 ? `${item.gold} 金牌` : '正式金牌';
    if (Number(item?.coins) > 0) return `${item.coins} 金幣`;
    if (Number(item?.gold) > 0) return `${item.gold} 金牌`;
    return '免費';
  }

  function canBuy(state, item) {
    if (item?.priceStatus === 'pending') return false;
    if (item?.currency === 'personalGold') {
      const gold = asObject(stateFrom(state).personalGold);
      const available = Number(gold.available);
      return trustedPersonalGold(state) && Number.isFinite(available) && available >= Number(item.gold || 0);
    }
    const wallet = asObject(stateFrom(state).wallet);
    return Number(wallet.coins || 0) >= Number(item?.coins || 0) && Number(wallet.gold || 0) >= Number(item?.gold || 0);
  }

  function itemView(state, item, selectedVariant) {
    const profile = profileOf(state);
    const isOwned = owned(state, item.id);
    const equipped = item.category === 'hair' || item.category === 'outfit' || item.category === 'car' || item.category === 'home'
      ? profile[item.category] === item.id : false;
    const formalGold = item.currency === 'personalGold';
    const trusted = trustedPersonalGold(state);
    const blockedReason = item.priceStatus === 'pending' ? '價格待訂，暫不開放購買' : formalGold && !trusted ? '正式金牌來源待驗證，無法購買' : null;
    const disabled = !isOwned && (Boolean(blockedReason) || !canBuy(state, item));
    return Object.freeze({
      id: item.id,
      name: item.name || item.id,
      category: item.category,
      owned: isOwned,
      equipped,
      price: priceFor(item),
      formalGold,
      trustedPersonalGold: trusted,
      blockedReason,
      disabled,
      variants: Array.isArray(item.variants) ? item.variants.map(choice => Object.freeze({ id: choice.id, name: choice.name || choice.id })) : [],
      selectedVariant: petVariant(state, item, selectedVariant),
      action: isOwned ? (equipped ? 'unequip' : item.category === 'pet' ? 'follow' : item.category === 'petAccessory' ? 'accessory' : 'equip') : 'purchase'
    });
  }

  function viewModel(state, shopId, selections) {
    const shop = SHOP_BY_ID[shopId] || SHOP_BY_ID.pet;
    const items = itemsForShop(state, shop.id);
    const pet = petOf(state);
    const petId = pet.inventoryId || null;
    return Object.freeze({
      shop: shop.id,
      title: shop.title,
      items: Object.freeze(items.map(item => itemView(state, item, selections?.get?.(item.id) || null))),
      pet: Object.freeze({
        inventoryId: petId,
        inventoryIds: pet.followers?.map(p => p.inventoryId) || (petId ? [petId] : []),
        accessoryInventoryId: pet.accessoryInventoryId || null,
        revision: Number.isSafeInteger(pet.revision) ? pet.revision : 0,
        active: Boolean(petId)
      }),
      personalGold: Object.freeze({ trusted: trustedPersonalGold(state), available: Number(asObject(stateFrom(state).personalGold).available) || 0 })
    });
  }

  const randomRequestId = () => {
    const cryptoObject = root?.crypto;
    if (cryptoObject && typeof cryptoObject.randomUUID === 'function') return cryptoObject.randomUUID();
    return `city-shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  };

  function freshStateFrom(result) {
    if (!result || typeof result !== 'object') return null;
    if (result.bootstrap && typeof result.bootstrap === 'object') return result.bootstrap;
    if (result.state && typeof result.state === 'object') return result.state;
    if (result.catalog && (result.profile || result.wallet || result.inventory || result.petCompanion)) return result;
    return null;
  }

  function createController(options = {}) {
    const config = asObject(options);
    let latestState = config.getState && typeof config.getState === 'function' ? stateFrom(config.getState()) : stateFrom(config.getState);
    let activeShop = SHOP_BY_ID[config.shopId]?.id || 'pet';
    let panel = null;
    let body = null;
    let status = null;
    let mounted = false;
    const purchasePending = new Map();
    const purchaseRequests = new Map();
    const variantSelections = new Map();
    const petPending = new Map();
    const petRequests = new Map();
    const equipPending = new Set();
    let petPreviewCleanup = null;

    const documentObject = () => config.document || root?.document || null;
    const make = (tag, text) => {
      const documentValue = documentObject();
      if (!documentValue || typeof documentValue.createElement !== 'function') return null;
      const element = documentValue.createElement(tag);
      if (text !== undefined) element.textContent = text;
      return element;
    };
    const message = text => {
      if (status) status.textContent = String(text || '');
      if (typeof config.onMessage === 'function' && text) config.onMessage(String(text));
    };
    const readState = () => {
      if (!latestState || Object.keys(latestState).length === 0) {
        latestState = config.getState && typeof config.getState === 'function' ? stateFrom(config.getState()) : stateFrom(config.getState);
      }
      return latestState;
    };

    function previewVariant(itemId, variantId) {
      const state = readState();
      const item = catalogOf(state).find(value => value.id === itemId);
      const choice = item?.variants?.find(value => value.id === variantId);
      if (!item || item.category !== 'pet' || !choice) return null;
      const companion = petOf(state);
      if (owned(state, itemId) && petVariant(state,item) !== variantId) {
        message('已收藏的 A 款毛色已保存，不能用預覽改色。');
        return null;
      }
      const documentValue = documentObject();
      const T = root?.THREE;
      const Art = root?.CozyPetArtA;
      if (!documentValue || !T || !Art) { message('目前瀏覽器尚未載入 A 款 3D 預覽。'); return null; }
      petPreviewCleanup?.();
      const dialog = make('dialog');
      if (!dialog) return null;
      dialog.className = 'city-shops__pet-preview';
      const title = make('h3', `${item.name} · ${choice.name || choice.id}`);
      const note = make('p', owned(state, itemId) ? '已保存毛色，只提供檢視。' : '這是購買前預覽，不會扣款。');
      const canvas = documentValue.createElement('canvas');
      canvas.width = 240; canvas.height = 220; canvas.setAttribute('aria-label', `${item.name}${choice.name || choice.id} 3D 預覽`);
      const close = make('button', '關閉'); close.type = 'button';
      dialog.append(title, canvas, note, close);
      (documentValue.body || documentValue.documentElement)?.append(dialog);
      let renderer;
      try {
        renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
        renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 1.5));
        renderer.setSize(240, 220, false);
      } catch { dialog.remove(); message('目前裝置無法開啟 A 款 3D 預覽。'); return null; }
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(28, 240 / 220, .1, 20); camera.position.set(0, .78, 3.1); camera.lookAt(0, .55, 0);
      scene.add(new T.HemisphereLight(0xfff4e7, 0x9db6b0, 1.8));
      const key = new T.DirectionalLight(0xffe0b2, 2.2); key.position.set(-2.4, 3.4, 3.2); scene.add(key);
      const model = Art.create(scene, item.kind); model.setVariant?.(variantId); model.group.scale.setScalar(1.2);
      let raf = 0, phase = 0, last = performance.now(), dragging = null, closed = false;
      const frame = now => { if (closed) return; if(now-last<33){raf=requestAnimationFrame(frame);return;} const dt = Math.min(.05, (now - last) / 1000); last = now; phase += dt * 1.8; model.animate?.(phase, false); renderer.render(scene, camera); raf = requestAnimationFrame(frame); };
      const cleanup = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); model.dispose?.(); renderer.dispose?.(); renderer.forceContextLoss?.(); dialog.remove(); if (petPreviewCleanup === cleanup) petPreviewCleanup = null; };
      petPreviewCleanup = cleanup;
      close.onclick = () => { if (typeof dialog.close === 'function') dialog.close(); cleanup(); };
      dialog.addEventListener?.('close', cleanup, { once: true });
      canvas.addEventListener('pointerdown', event => { dragging = { id: event.pointerId, x: event.clientX }; canvas.setPointerCapture?.(event.pointerId); });
      canvas.addEventListener('pointermove', event => { if (!dragging || dragging.id !== event.pointerId) return; model.group.rotation.y += (event.clientX - dragging.x) * .012; dragging.x = event.clientX; });
      canvas.addEventListener('pointerup', () => { dragging = null; });
      if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.hidden = false;
      raf = requestAnimationFrame(frame);
      return dialog;
    }

    function setState(next) {
      if (next !== undefined) latestState = stateFrom(next);
      else if (config.getState && typeof config.getState === 'function') latestState = stateFrom(config.getState());
      render();
      return latestState;
    }

    function render() {
      if (!mounted || !body) return;
      const oldScroll = Number(body.scrollTop) || 0;
      body.replaceChildren();
      const state = readState();
      const model = viewModel(state, activeShop, variantSelections);
      const shop = SHOP_BY_ID[model.shop];
      const header = make('div');
      if (header) header.className = 'city-shops__section-head';
      const heading = make('h3', shop.title);
      if (heading) header?.append(heading);
      const visit = make('button', '走到店門口');if(visit){visit.type='button';visit.dataset.action='visit';visit.onclick=()=>config.onVisit?.(activeShop);header?.append(visit);}
      if (shop.id === 'pet') {
        const pet = model.pet;
        const label = pet.active ? `${pet.inventoryIds.length} 隻寵物同行` : '尚未跟隨寵物';
        const allIds = model.items.filter(item => item.category === 'pet' && item.owned).map(item => inventoryIdFor(state, item.id));
        if (allIds.length > 1) {
          const all = make('button', '全部帶上');
          all.type = 'button';
          all.disabled = petPending.size > 0 || allIds.every(id => pet.inventoryIds.includes(id));
          all.onclick = () => controller.selectPet([...new Set([...pet.inventoryIds, ...allIds])]).catch(() => {});
          header?.append(all);
        }
        const petStatus = make('span', label);
        if (petStatus) { petStatus.className = 'city-shops__pet-status'; header?.append(petStatus); }
      }
      if (header) body.append(header);
      if (!model.items.length) {
        const empty = make('p', '此店尚未提供可展示的原有目錄資料。');
        if (empty) { empty.className = 'city-shops__empty'; body.append(empty); }
      }
      for (const item of model.items) {
        const source = catalogOf(state).find(value => value.id === item.id);
        const card = make('article');
        if (!card) continue;
        card.className = `city-shops__item${item.owned ? ' is-owned' : ''}${item.equipped ? ' is-equipped' : ''}`;
        card.dataset.itemId = item.id;
        const name = make('strong', item.name);
        const meta = make('small', `${({hair:'髮型',outfit:'服裝',car:'交通工具',home:'房屋',supplies:'生活用品',furniture:'家具',pet:'寵物',petAccessory:'寵物配件'})[item.category]||'收藏'} · ${item.price}`);
        if (name) card.append(name);
        if (meta) card.append(meta);
        const row = make('div');
        if (row) row.className = 'city-shops__item-actions';
        if (item.variants.length) {
          const variants = make('div');
          if (variants) {
            variants.className = 'city-shops__variants';
            variants.setAttribute('aria-label', `${item.name}毛色`);
            for (const choice of item.variants) {
              const variant = make('button', choice.name);
              if (!variant) continue;
              variant.type = 'button';
              variant.dataset.action = 'pet-variant';
              variant.dataset.variant = choice.id;
              variant.setAttribute('aria-pressed', String(item.selectedVariant === choice.id));
              const locked = item.owned && item.selectedVariant !== choice.id;
              variant.disabled = locked;
              variant.title = locked ? '已保存毛色，不能改色' : item.owned ? '已保存毛色' : '選擇預覽毛色';
              variant.onclick = () => { if (locked) return; variantSelections.set(item.id, choice.id); render(); };
              variants.append(variant);
              const preview = make('button', '3D預覽');
              if (preview) { preview.type = 'button'; preview.dataset.action = 'pet-variant-preview'; preview.disabled = locked; preview.onclick = () => controller.previewVariant(item.id, choice.id); variants.append(preview); }
            }
            card.append(variants);
          }
        }
        if (['home','car'].includes(item.category) && typeof config.onPreview === 'function') {
          const preview = make('button', '預覽');
          if (preview) { preview.type = 'button'; preview.dataset.action = item.category==='home'?'preview-home':'preview-item'; preview.onclick = () => config.onPreview(item.id); row?.append(preview); }
        }
        if(item.category==='home'&&item.owned&&typeof config.onEnterHome==='function'){const enter=make('button','走進我的家');enter.type='button';enter.dataset.action='enter-home';enter.onclick=()=>config.onEnterHome(item.id);row?.append(enter);}
        if (item.blockedReason) {
          const note = make('span', item.blockedReason);
          if (note) { note.className = 'city-shops__notice'; row?.append(note); }
        }
        if (!item.owned) {
          const button = make('button', item.disabled ? (item.blockedReason || '金幣不足') : `購買 ${item.price}`);
          if (button) { button.type = 'button'; button.dataset.action = 'purchase'; button.disabled = item.disabled; button.onclick = () => { const request = controller.purchase(item.id, item.selectedVariant); request?.catch?.(() => {}); }; row?.append(button); }
        } else if (item.category === 'pet') {
          const invId = inventoryIdFor(state, item.id);
          const ids = model.pet.inventoryIds;
          const current = ids.includes(invId);
          const button = make('button', current ? '取消跟隨' : '跟隨');
          if (button) { button.type = 'button'; button.dataset.action = current ? 'pet-cancel' : 'pet-select'; button.disabled = petPending.size > 0 || !item.owned; button.setAttribute('aria-pressed', String(current)); button.onclick = () => { const request = controller.selectPet(current ? ids.filter(id => id !== invId) : [...ids, invId]); request?.catch?.(() => {}); }; row?.append(button); }
        } else if (item.category === 'petAccessory') {
          const invId = inventoryIdFor(state, item.id);
          const current = model.pet.accessoryInventoryId === invId;
          const button = make('button', current ? '取下配件' : '首隻穿戴');
          if (button) { button.type = 'button'; button.dataset.action = current ? 'pet-accessory-clear' : 'pet-accessory-select'; button.disabled = petPending.size > 0 || !item.owned || !model.pet.active; button.onclick = () => { const request = controller.selectPet(model.pet.inventoryIds, current ? null : invId, true); request?.catch?.(() => {}); }; row?.append(button); }
        } else if (item.owned && (item.category === 'hair' || item.category === 'outfit' || item.category === 'car' || item.category === 'home')) {
          const button = make('button', item.equipped ? '收回' : '使用');
          if (button) { button.type = 'button'; button.dataset.action = item.equipped ? 'unequip' : 'equip'; button.onclick = () => { const request = controller.equip(item.equipped ? '' : item.id, item.category); request?.catch?.(() => {}); }; row?.append(button); }
        } else if (!item.owned) {
          const button = make('button', item.disabled ? (item.blockedReason || '目前不可購買') : `購買 ${item.price}`);
          if (button) { button.type = 'button'; button.dataset.action = 'purchase'; button.disabled = item.disabled; button.onclick = () => { const request = controller.purchase(item.id, item.selectedVariant); request?.catch?.(() => {}); }; row?.append(button); }
        } else {
          const ownedText = make('span', '已收藏，可從手帳背包使用／布置');
          if (ownedText) row?.append(ownedText);
        }
        if (source?.description) {
          const description = make('small', source.description);
          if (description) { description.className = 'city-shops__description'; card.append(description); }
        }
        if (row) card.append(row);
        body.append(card);
      }
      body.scrollTop = oldScroll;
    }

    function mount(parent) {
      if (mounted) return panel;
      const documentValue = documentObject();
      const host = parent || config.mount || documentValue?.body;
      if (!host) return null;
      panel = make('section');
      if (!panel) return null;
      panel.id = 'city-shops';
      panel.className = 'city-shops';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      const top = make('div');
      if (top) top.className = 'city-shops__topbar';
      const heading = make('h2', '小城商店');
      if (heading) top?.append(heading);
      const close = make('button', '關閉');
      if (close) { close.type = 'button'; close.className = 'city-shops__close'; close.dataset.action = 'close'; close.onclick = controller.close; top?.append(close); }
      if (top) panel.append(top);
      const tabs = make('nav');
      if (tabs) {
        tabs.className = 'city-shops__tabs';
        tabs.setAttribute('aria-label', '商店分類');
        for (const shop of SHOP_DEFINITIONS) {
          const tab = make('button', shop.title);
          if (!tab) continue;
          tab.type = 'button'; tab.dataset.shopId = shop.id; tab.onclick = () => controller.open(shop.id);
          tabs.append(tab);
        }
        panel.append(tabs);
      }
      body = make('div');
      if (!body) return null;
      body.className = 'city-shops__body';
      panel.append(body);
      status = make('p');
      if (status) { status.className = 'city-shops__status'; status.setAttribute('aria-live', 'polite'); panel.append(status); }
      host.append(panel);
      mounted = true;
      render();
      return panel;
    }

    function invokePurchase(itemId, selectedVariant) {
      const item = catalogOf(readState()).find(value => value.id === itemId);
      const variant = petVariant(readState(), item, selectedVariant || variantSelections.get(itemId));
      const pendingKey = `${itemId}:${variant || ''}`;
      if (purchasePending.has(pendingKey)) return purchasePending.get(pendingKey);
      if (typeof config.purchase !== 'function') { message('目前尚未接上購買驗證。'); return null; }
      if (!item || !canBuy(readState(), item) || (item.currency === 'personalGold' && !trustedPersonalGold(readState()))) {
        message(item?.priceStatus === 'pending' ? '價格待訂，暫不開放購買。' : item?.currency === 'personalGold' ? '正式金牌來源待驗證，無法購買。' : '目前餘額不足或商品不可購買。');
        return null;
      }
      const requestId = purchaseRequests.get(pendingKey) || randomRequestId();
      purchaseRequests.set(pendingKey, requestId);
      const pending = Promise.resolve().then(() => config.purchase(itemId, requestId, variant)).then(result => {
        const fresh = freshStateFrom(result);
        if (fresh) setState(fresh);
        purchaseRequests.delete(pendingKey);
        message(`已更新${item?.name || itemId}的庫存。`);
        return result;
      }).catch(error => {
        message(error?.message || '購買未完成，請稍後重試。');
        throw error;
      }).finally(() => purchasePending.delete(pendingKey));
      purchasePending.set(pendingKey, pending);
      return pending;
    }

    async function invokeEquip(itemId, category) {
      const key = category || 'appearance';
      if (equipPending.has(key)) return null;
      if (typeof config.equip !== 'function') { message('目前尚未接上裝備驗證。'); return null; }
      equipPending.add(key);
      try {
        const result = await config.equip(itemId || '', category);
        const fresh = freshStateFrom(result);
        if (fresh) setState(fresh);
        message(itemId ? '已更新裝備。' : '已收回裝備。');
        return result;
      } catch (error) {
        message(error?.message || '裝備未完成，請稍後重試。');
        throw error;
      } finally { equipPending.delete(key); }
    }

    async function invokeSelectPet(inventoryId, accessoryInventoryId, accessorySpecified) {
      if (typeof config.selectPet !== 'function') { message('目前尚未接上寵物驗證。'); return null; }
      const state = readState();
      const companion = petOf(state);
      const expectedRevision = Number.isSafeInteger(companion.revision) ? companion.revision : 0;
      const selection = Array.isArray(inventoryId) ? { inventoryIds: inventoryId } : { inventoryId: inventoryId ?? null };
      const bodyValue = { ...selection, expectedRevision, requestId: '' };
      if (accessorySpecified) bodyValue.accessoryInventoryId = accessoryInventoryId ?? null;
      const key = JSON.stringify([selection, Boolean(accessorySpecified), accessoryInventoryId ?? null, expectedRevision]);
      if (petPending.has(key)) return petPending.get(key);
      const requestId = petRequests.get(key) || randomRequestId();
      petRequests.set(key, requestId);
      bodyValue.requestId = requestId;
      const pending = Promise.resolve().then(() => config.selectPet(bodyValue)).then(result => {
        const fresh = freshStateFrom(result);
        if (fresh) setState(fresh);
        petRequests.delete(key);
        message((Array.isArray(inventoryId) ? inventoryId.length : inventoryId) ? '已更新寵物跟隨設定。' : '已取消寵物跟隨。');
        return result;
      }).catch(error => {
        message(error?.message || '寵物設定未完成，請稍後重試。');
        throw error;
      }).finally(() => { petPending.delete(key); render(); });
      petPending.set(key, pending);
      render();
      return pending;
    }

    const controller = {
      mount,
      open(shopId = 'pet') {
        if (!SHOP_BY_ID[shopId]) shopId = 'pet';
        activeShop = shopId;
        const element = mount();
        if (!element) return false;
        element.hidden = false;
        render();
        return element;
      },
      close() { if (panel) panel.hidden = true; },
      setState,
      purchase: invokePurchase,
      previewVariant,
      equip: invokeEquip,
      selectPet: invokeSelectPet,
      view() { return viewModel(readState(), activeShop, variantSelections); },
      get activeShop() { return activeShop; },
      get element() { return panel; }
    };
    return controller;
  }

  let defaultController = null;
  function init(options = {}) {
    defaultController = createController(options);
    return defaultController;
  }
  function defaultApi(method, ...args) {
    if (!defaultController) defaultController = createController({});
    return defaultController[method](...args);
  }

  return Object.freeze({
    shops: SHOP_DEFINITIONS,
    init,
    // Convenience facade for hosts that keep a single city-shops instance.
    setState: (...args) => defaultApi('setState', ...args),
    open: (...args) => defaultApi('open', ...args),
    close: (...args) => defaultApi('close', ...args),
    itemsForShop,
    viewModel,
    trustedPersonalGold
  });
});
