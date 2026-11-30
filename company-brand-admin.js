/* Frota360 8.9.1.6 — logomarca por empresa, sem compartilhar imagens entre clientes.
 * O servidor controla autorização e valida se o arquivo pertence à empresa.
 */
(function () {
  'use strict';
  const BUCKET = 'company-logos';
  const MAX_SIZE = 3 * 1024 * 1024;
  const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  let requestId = 0;
  let previewObjectUrl = null;
  let savedPath = '';
  let uploading = false;
  const el = id => document.getElementById(id);
  const msg = value => { const x = el('v890LogoMsg'); if (x) x.textContent = value; };
  const currentId = () => String(window.v890CompanyId || v890CompanyId || '');

  function releasePreview() {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }
  function showImage(url) {
    const img = el('v890LogoPreview'), placeholder = el('v890LogoPlaceholder');
    if (!img || !placeholder) return;
    if (!url) {
      img.style.display = 'none';
      img.removeAttribute('src');
      placeholder.style.display = '';
      return;
    }
    img.onload = () => { img.style.display = ''; placeholder.style.display = 'none'; };
    img.onerror = () => {
      img.style.display = 'none';
      placeholder.style.display = '';
      placeholder.textContent = 'Imagem indisponível';
    };
    img.src = url;
  }
  async function signedLogoUrl(path) {
    if (!path) return '';
    const source = f360CompanyLogoSource(path);
    if (source.url) return source.url;
    if (!source.path) return '';
    const { data, error } = await SB.storage.from(BUCKET).createSignedUrl(source.path, 3600);
    if (error) throw error;
    return data?.signedUrl || '';
  }
  function reset() {
    ++requestId;
    releasePreview();
    savedPath = '';
    const file = el('v890LogoFile');
    if (file) file.value = '';
    const placeholder = el('v890LogoPlaceholder');
    if (placeholder) placeholder.textContent = 'Sem logomarca';
    showImage('');
    msg('Escolha uma imagem e clique em Salvar logomarca.');
  }
  async function openEditor(companyId) {
    reset();
    const seq = requestId;
    msg('Consultando a logomarca atual...');
    try {
      const { data, error } = await SB.rpc('platform_get_company_logo', { p_company_id: companyId });
      if (error) throw error;
      if (seq !== requestId || currentId() !== String(companyId)) return;
      savedPath = data || '';
      if (!savedPath) { msg('Sem imagem cadastrada. Escolha uma para enviar.'); return; }
      const url = await signedLogoUrl(savedPath);
      if (seq !== requestId || currentId() !== String(companyId)) return;
      if (!el('v890LogoFile')?.files?.length) {
        showImage(url);
        msg('Logomarca atual carregada. Selecione outra imagem para substituir.');
      }
    } catch (error) {
      if (seq !== requestId) return;
      console.warn('Consulta de logomarca:', error);
      msg('Não foi possível consultar a logomarca. Confira se o SQL da versão 8.9.1.6 foi aplicado. ' + (error?.message || ''));
    }
  }
  async function validFile(file) {
    if (!file) return false;
    if (!TYPES[file.type]) throw new Error('Escolha um arquivo PNG, JPG ou WebP.');
    if (file.size < 20 || file.size > MAX_SIZE) throw new Error('A imagem deve ter até 3 MB.');
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10;
    const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
    if (!(file.type === 'image/png' && png || file.type === 'image/jpeg' && jpg || file.type === 'image/webp' && webp)) {
      throw new Error('O conteúdo do arquivo não corresponde ao formato informado.');
    }
    return true;
  }
  async function picked() {
    releasePreview();
    const file = el('v890LogoFile')?.files?.[0];
    if (!file) {
      if (savedPath) {
        try { showImage(await signedLogoUrl(savedPath)); } catch (_) { showImage(''); }
      } else showImage('');
      msg('Nenhuma imagem selecionada.');
      return;
    }
    try {
      await validFile(file);
      previewObjectUrl = URL.createObjectURL(file);
      showImage(previewObjectUrl);
      msg('Prévia pronta. Clique em Salvar logomarca para enviar esta imagem.');
    } catch (error) {
      el('v890LogoFile').value = '';
      msg(error.message);
    }
  }
  async function uploadSelected(companyId) {
    const file = el('v890LogoFile')?.files?.[0];
    if (!file) return false;
    if (uploading) throw new Error('Aguarde o envio anterior terminar.');
    await validFile(file);
    if (!companyId || currentId() !== String(companyId)) throw new Error('A empresa selecionada mudou. Abra a edição novamente.');
    uploading = true;
    try {
    msg('Enviando logomarca...');
    const unique = (crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^a-z0-9-]/gi, '');
    const path = `${companyId}/${unique}.${TYPES[file.type]}`;
    const { error: uploadError } = await SB.storage.from(BUCKET).upload(path, file, {
      cacheControl: '3600', contentType: file.type, upsert: false
    });
    if (uploadError) throw new Error('O envio da imagem falhou: ' + uploadError.message);
    msg('Imagem enviada. Atualizando o cadastro da empresa...');
    const { error: saveError } = await SB.rpc('platform_set_company_logo', { p_company_id: companyId, p_logo_path: path });
    if (saveError) {
      // O upload não altera o cadastro se a validação do banco falhar.
      // Remove somente o arquivo recém-criado nesta operação.
      try { await SB.storage.from(BUCKET).remove([path]); } catch (_) {}
      throw new Error('O banco não conseguiu associar a imagem: ' + saveError.message);
    }
    savedPath = path;
    el('v890LogoFile').value = '';
    if (currentCompany?.id === companyId) {
      currentCompany.logo_path = path;
      await f360ShowCompanyLogo();
    }
    releasePreview();
    try { showImage(await signedLogoUrl(path)); } catch (error) { console.warn('Prévia da logomarca:', error); }
    msg('Logomarca atualizada com sucesso.');
    return true;
    } finally { uploading = false; }
  }
  async function saveOnly() {
    const companyId = currentId();
    const btn = el('v890LogoSaveOnly');
    if (!el('v890LogoFile')?.files?.length) { msg('Escolha uma imagem antes de salvar.'); return; }
    btn.disabled = true;
    try {
      await uploadSelected(companyId);
      if (typeof v88Load === 'function') await v88Load();
    } catch (error) {
      msg('Não foi possível salvar a logomarca: ' + (error?.message || 'Tente novamente.'));
    } finally { btn.disabled = false; }
  }
  async function removeLogo() {
    const companyId = currentId();
    if (!companyId) return;
    if (!confirm('Remover a logomarca desta empresa? As imagens das outras empresas não serão alteradas.')) return;
    const btn = el('v890LogoRemove');
    btn.disabled = true;
    msg('Removendo a referência da logomarca...');
    try {
      const { error } = await SB.rpc('platform_set_company_logo', { p_company_id: companyId, p_logo_path: null });
      if (error) throw error;
      reset();
      if (currentCompany?.id === companyId) {
        currentCompany.logo_path = null;
        await f360ShowCompanyLogo();
      }
      msg('Logomarca removida deste cadastro.');
    } catch (error) { msg('Não foi possível remover a logomarca: ' + (error?.message || 'Erro desconhecido.')); }
    finally { btn.disabled = false; }
  }
  window.f360LogoOpenEditor = openEditor;
  window.f360LogoReset = reset;
  window.f360LogoPicked = picked;
  window.f360LogoUploadSelected = uploadSelected;
  window.f360LogoRemove = removeLogo;
  window.f360LogoSaveOnly = saveOnly;
})();
