// Camera icon for search bars (white circle + navy icon + orange ring baked in
// so it stays visible on dark and light search bars): opens the photo sheet, starts the search
// and goes to the results page (/search/photo).
import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Icon from './Icon';
import PhotoSearchSheet from './PhotoSearchSheet';
import { startPhotoSearch } from '../lib/photoSearch';
import { t as translate } from '../i18n/core';

export default function CameraSearchButton({ className = '', iconClassName = 'text-[24px]' }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  function onPick(file) {
    startPhotoSearch(file);
    if (pathname !== '/search/photo') navigate('/search/photo');
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`bg-white text-[#091F52] ring-2 ring-[#F58220] shadow-md hover:bg-orange-50 active:scale-95 transition ${className}`} aria-label={translate("Search with a photo")} title={translate("Search with a photo")}>
        <Icon name="photo_camera" className={iconClassName} />
      </button>
      <PhotoSearchSheet open={open} onClose={() => setOpen(false)} onPick={onPick} />
    </>
  );
}
