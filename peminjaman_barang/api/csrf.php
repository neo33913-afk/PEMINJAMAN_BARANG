<?php
require_once __DIR__ . '/../config/auth.php';
wajib_method('GET');

sukses(['csrf_token' => csrf_token()], 'Token CSRF dibuat.');