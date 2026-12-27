/**
 * Home Hub — project photos.
 *
 * Kept in this account's Drive, in the "Home Hub photos" folder. They're never shared by link:
 * the app asks for one by id and gets the picture back, and that needs the household key.
 */

var PHOTO_FOLDER_ = 'Home Hub photos';
var PHOTO_MAX_CHARS_ = 4 * 1024 * 1024;

function photoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) {
    try {
      var known = DriveApp.getFolderById(id);
      if (!known.isTrashed()) return known;
    } catch (e) { /* deleted: make a new one */ }
  }
  var folder = DriveApp.createFolder(PHOTO_FOLDER_);
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function photoId_(req) {
  var id = String(req.id || '');
  if (!/^pho_[a-z0-9]{10}$/.test(id)) throw apiError_('bad_id', 'That isn\'t a photo id.');
  return id;
}

/** Only looks inside the photo folder, so nothing else in Drive can be reached this way. */
function photoFile_(id) {
  var files = photoFolder_().getFilesByName(id + '.jpg');
  while (files.hasNext()) {
    var f = files.next();
    if (!f.isTrashed()) return f;
  }
  return null;
}

function apiPhotoAdd_(req) {
  var id = photoId_(req);
  var data = String(req.data || '');
  if (!data || data.length > PHOTO_MAX_CHARS_) throw apiError_('bad_photo', 'That photo is too big or didn\'t arrive.');
  var bytes;
  try { bytes = Utilities.base64Decode(data); } catch (e) { throw apiError_('bad_photo', 'That photo didn\'t arrive properly.'); }
  if ((bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8) throw apiError_('bad_photo', 'Photos have to be JPEG pictures.');
  return withLock_(function () {
    // Sending the same photo again (after a dropped connection) doesn't add a second copy.
    if (!photoFile_(id)) photoFolder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', id + '.jpg'));
    return { id: id };
  });
}

function apiPhotoGet_(req) {
  var f = photoFile_(photoId_(req));
  if (!f) throw apiError_('not_found', 'That photo isn\'t in the hub\'s Drive.');
  return { id: req.id, data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/** Goes to Drive's trash, where it can be recovered for 30 days. */
function apiPhotoDelete_(req) {
  var f = photoFile_(photoId_(req));
  if (f) f.setTrashed(true);
  return { deleted: true };
}
