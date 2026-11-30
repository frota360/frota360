const fuelCardPhoto = document.getElementById("fuelCardPhoto");
const fuelCardReference = document.getElementById("fuelCardReference");
const fuelCardPreview = document.getElementById("fuelCardPreview");
const fuelCardRemove = document.getElementById("fuelCardRemove");
let savedCardPhoto = null;
let savedCardReference = "";
let removeCardPhoto = false;
let localCardPreview = null;
let previewVersion = 0;

function showFuelCardPreview(url) {
  if (localCardPreview) URL.revokeObjectURL(localCardPreview);
  localCardPreview = url?.startsWith("blob:") ? url : null;
  if (url) fuelCardPreview.src = url;
  else fuelCardPreview.removeAttribute("src");
  fuelCardPreview.classList.toggle("hidden", !url);
  fuelCardRemove.classList.toggle("hidden", !(url || (savedCardPhoto && !removeCardPhoto)));
}

async function loadFuelCard(vehicle = {}) {
  const version = ++previewVersion;
  savedCardPhoto = vehicle.fuel_card_photo_path || null;
  savedCardReference = vehicle.fuel_card_reference || "";
  fuelCardReference.value = savedCardReference;
  fuelCardPhoto.value = "";
  removeCardPhoto = false;
  showFuelCardPreview(null);
  if (!savedCardPhoto) return;
  const result = await SB.storage.from("vehicle-documents").createSignedUrl(savedCardPhoto, 900);
  if (version === previewVersion) showFuelCardPreview(result.data?.signedUrl);
}

fuelCardPhoto.addEventListener("change", () => {
  const file = fuelCardPhoto.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    fuelCardPhoto.value = "";
    loadFuelCardPreviewAfterInvalidFile();
    return;
  }
  ++previewVersion;
  removeCardPhoto = false;
  showFuelCardPreview(URL.createObjectURL(file));
});

function loadFuelCardPreviewAfterInvalidFile() {
  const reference = fuelCardReference.value;
  loadFuelCard({fuel_card_photo_path: savedCardPhoto, fuel_card_reference: savedCardReference});
  fuelCardReference.value = reference;
  setMsg(vehicleMsg, "Escolha uma foto JPG, PNG ou WebP.");
}

fuelCardRemove.addEventListener("click", () => {
  ++previewVersion;
  fuelCardPhoto.value = "";
  removeCardPhoto = Boolean(savedCardPhoto);
  showFuelCardPreview(null);
});

async function saveFuelCardPhoto(vehicleId, companyId) {
  const file = fuelCardPhoto.files[0];
  if (!file && !removeCardPhoto) return;
  const bucket = SB.storage.from("vehicle-documents");
  const previous = savedCardPhoto;
  let path = null;
  if (file) {
    const ext = {"image/jpeg":"jpg", "image/png":"png", "image/webp":"webp"}[file.type];
    if (!ext) throw new Error("Escolha uma foto JPG, PNG ou WebP.");
    path = companyId + "/" + vehicleId + "/fuel-card-" + crypto.randomUUID() + "." + ext;
    const upload = await bucket.upload(path, file, {contentType: file.type});
    if (upload.error) throw new Error("Foto do cartão: " + upload.error.message);
  }
  let update = SB.from("vehicles").update({fuel_card_photo_path: path})
    .eq("company_id", companyId).eq("id", vehicleId);
  update = previous ? update.eq("fuel_card_photo_path", previous) : update.is("fuel_card_photo_path", null);
  const result = await update.select("id").maybeSingle();
  if (result.error || !result.data) {
    if (path && (!result.error || result.error.code)) await bucket.remove([path]);
    throw new Error(result.error?.message || "O cadastro mudou. Reabra o veículo para atualizar a foto.");
  }
  savedCardPhoto = path;
  removeCardPhoto = false;
  fuelCardPhoto.value = "";
  if (previous) await bucket.remove([previous]);
}
