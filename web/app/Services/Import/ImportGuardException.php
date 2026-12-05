<?php

namespace App\Services\Import;

use RuntimeException;

class ImportGuardException extends RuntimeException
{
    /**
     * @param  array<string, mixed>  $context
     */
    public function __construct(
        public readonly string $guardCode,
        string $message,
        public readonly array $context = []
    ) {
        parent::__construct($message);
    }
}
