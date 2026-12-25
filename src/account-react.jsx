import React, {useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Alert, Avatar, Button, Chip, Toast, toast} from '@heroui/react';
import {Camera, Check, TrashBin} from '@gravity-ui/icons';
import {authorizedFetch} from './appwrite-client.js';

const csrf = () => document.cookie.split('; ').find(value => /^(?:__Host-)?auereo_csrf=/.test(value))?.split('=')[1] || '';
const notify = (message, isError = false) => {
  const text = String(message || 'Auereo updated');
  if (isError) toast.danger(text);
  else toast.success(text);
};
window.AuereoHeroToast = notify;

async function request(url, options = {}) {
  return authorizedFetch(url, options);
}

const resizeImage = file => new Promise((resolve, reject) => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) return reject(new Error('Choose a PNG, JPEG, or WebP image under 6 MB.'));
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('The image could not be read.'));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error('The image could not be opened.'));
    image.onload = () => {
      const size = 192, canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const context = canvas.getContext('2d');
      const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
      const sourceX = (image.naturalWidth - sourceSize) / 2;
      const sourceY = (image.naturalHeight - sourceSize) / 2;
      context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, size, size);
      const result = canvas.toDataURL('image/jpeg', .78);
      if (result.length > 66000) return reject(new Error('This image is still too large after resizing. Try a simpler photo.'));
      resolve(result);
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
});

function ProfileImage({initialUser}) {
  const input = useRef(null);
  const [user, setUser] = useState(initialUser);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasAvatar = /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(user.avatarImage || '');
  const publish = next => {
    setUser(next);
    window.dispatchEvent(new CustomEvent('auereo:avatar-updated', {detail: {user: next}}));
  };
  const upload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError('');
    try {
      const image = await resizeImage(file);
      const {user: next} = await request('/api/account/avatar', {method: 'POST', body: JSON.stringify({image})});
      publish(next); notify('Profile photo updated.');
    } catch (uploadError) { setError(uploadError.message); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setError('');
    try { const {user: next} = await request('/api/account/avatar', {method: 'DELETE'}); publish(next); notify('Profile photo removed.'); }
    catch (removeError) { setError(removeError.message); }
    finally { setBusy(false); }
  };
  return <div className="profile-image-manager">
    <Avatar className="profile-image-avatar" color="accent" variant="soft">
      {hasAvatar ? <Avatar.Image src={user.avatarImage} alt={`${user.name} profile`} /> : null}
      <Avatar.Fallback>{user.avatar}</Avatar.Fallback>
    </Avatar>
    <div className="profile-image-copy"><strong>Profile photo</strong><span>Square PNG, JPEG, or WebP. Auereo resizes it locally.</span></div>
    <div className="profile-image-actions">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} hidden />
      <Button variant="secondary" size="sm" isPending={busy} onPress={() => input.current?.click()}><Camera /> {hasAvatar ? 'Replace' : 'Upload'}</Button>
      {hasAvatar ? <Button variant="ghost" size="sm" isIconOnly isDisabled={busy} aria-label="Remove profile photo" onPress={remove}><TrashBin /></Button> : null}
    </div>
    {error ? <Alert status="danger" className="profile-image-error"><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert> : <div className="profile-storage-status">
      <Chip size="sm" variant="soft" color="success"><Check /><Chip.Label>Stored securely</Chip.Label></Chip>
      <span>Private to your Auereo ID</span>
    </div>}
  </div>;
}

const providerRoot = document.createElement('div');
providerRoot.id = 'account-react-services';
document.body.append(providerRoot);
createRoot(providerRoot).render(<Toast.Provider placement="bottom end" width={340} maxVisibleToasts={3} />);

let profileRoot;
window.addEventListener('auereo:profile-ready', event => {
  const node = document.getElementById('profile-avatar-root');
  if (!node || profileRoot) return;
  profileRoot = createRoot(node);
  profileRoot.render(<ProfileImage initialUser={event.detail.user} />);
});
