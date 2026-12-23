-- Initial users for a separate D1 database. Password values are salted password hashes.
INSERT INTO users(id,name,email,role,password,must_change) VALUES
  ('ADMIN', 'Quản trị viên', 'admin@pvcfc.com.vn', 'admin', 'vOiYZFJZW9I-1F76_IAgcdH3.LxWJkQZMXoAwDbVfkbiFIwHfpmpG0C9DPN9srkaFibQ', 1),
  ('NV01', 'Nguyễn Minh An', 'nv01@pvcfc.com.vn', 'member', 'nT8-HbWrMxTV3Uq3TuIwVF8K.dMX6Y5kT98h9sHmZ1u1j5_K4YLW13wUGrfbySIJlmO4', 1),
  ('NV02', 'Trần Thu Bình', 'nv02@pvcfc.com.vn', 'member', '1ecCeD9L9UEm6eKXAAscaL5e.DbNq5qgNXMTimy6M6WTJW5XrKQ3lPnJJmZisa681BA4', 1),
  ('NV03', 'Lê Quốc Cường', 'nv03@pvcfc.com.vn', 'member', 'Q-bT17mao-SobtfSyFDp7z4L.ceprGnXTqogyM1s_fXFXHgLUaUB3cHFUo16oy9ZTurI', 1),
  ('NV04', 'Phạm Mỹ Duyên', 'nv04@pvcfc.com.vn', 'member', 'm0fUJ-2Y85bej1DfGZWTiFrs._YnPzt04Jz4JB7_-bUXtlYboU5pHnq4p6PKms8xmYGQ', 1),
  ('NV05', 'Hoàng Đức Giang', 'nv05@pvcfc.com.vn', 'member', 'YDM1OEK3UJhM5pAgfDszFr50.NYsYa_kpw748JRqf5wBJL4tneyq_9ePwWEt7-B_j0XU', 1),
  ('NV06', 'Võ Thanh Hà', 'nv06@pvcfc.com.vn', 'member', '5jZFdQAuDg1N5pCNJMThFJv_.pEBM2OHKj9XL3e-OdLqDNPqHl4WvVWyAkAKeaI3aacE', 1),
  ('NV07', 'Đặng Quang Huy', 'nv07@pvcfc.com.vn', 'member', 'VyrrOBlJVkoVkcYmiY-lYpk7.ZoUbIQUJ8zlQ01uOvuNFDd8ULNkXYHodYwpSVvjkXUo', 1),
  ('NV08', 'Bùi Ngọc Linh', 'nv08@pvcfc.com.vn', 'member', 'sdOUPakWEi0FtDTkdhLG0Zpm.n6eugbtwLzvbw0WWvgtOhTrlNSV9ncm_2LJwIJHBzWk', 1),
  ('NV09', 'Đỗ Hoài Nam', 'nv09@pvcfc.com.vn', 'member', 'avVPE74aUSKlfLfUWoCEDhLX.BhU7HPCiO7Hdt1ZGZfwbvqjcOMFzoLgdDI4byyIZQ2I', 1),
  ('NV10', 'Ngô Mai Phương', 'nv10@pvcfc.com.vn', 'member', 'jH7L-94H2Hv7zkEVXZyTYs2e.8ebWwTI8cZBk6j8aJYbMI4k22IE8u-t18Q3lZuz4QrY', 1)
ON CONFLICT DO NOTHING;
