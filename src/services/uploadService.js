/**
 * uploadService.js
 * Upload ảnh qua Backend Node.js → Cloudinary
 * Luồng: Frontend → Backend (POST /api/v1/upload/image) → Cloudinary → URL trả về
 */

import { apiClient } from '../lib/apiClient';

/**
 * Upload một file ảnh qua Backend lên Cloudinary (hoặc kho lưu trữ cục bộ)
 * @param {File} file - File ảnh từ input hoặc drag & drop
 * @returns {Promise<string>} URL ảnh trả về
 */
export async function uploadImageToCloudinary(file, _options = {}) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('File không hợp lệ. Chỉ chấp nhận ảnh (jpg, png, webp...)');
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ảnh quá lớn. Kích thước tối đa là 10MB');
  }

  const formData = new FormData();
  formData.append('image', file);

  try {
    const { data } = await apiClient.post('/upload/image', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    if (!data?.success || !data?.data?.url) {
      throw new Error('Backend không trả về URL ảnh hợp lệ');
    }

    return data.data.url;
  } catch (err) {
    const msg = err?.response?.data?.error?.message || err?.message || 'Upload ảnh thất bại';
    throw new Error(msg);
  }
}

/**
 * Upload từ base64 string — chuyển sang File rồi upload qua backend
 * @param {string} base64DataUrl - Chuỗi data:image/...;base64,...
 * @returns {Promise<string>} URL ảnh trên Cloudinary
 */
export async function uploadBase64ToCloudinary(base64DataUrl, options = {}) {
  // Chuyển base64 thành File object
  const res = await fetch(base64DataUrl);
  const blob = await res.blob();
  const file = new File([blob], 'upload.jpg', { type: blob.type || 'image/jpeg' });
  return uploadImageToCloudinary(file, options);
}
