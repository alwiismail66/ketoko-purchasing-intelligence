<?php

namespace Tests\Feature;

use Tests\TestCase;

class ExampleTest extends TestCase
{
    public function test_root_redirects_to_planning_worklist(): void
    {
        $response = $this->get('/');

        $response->assertRedirect(route('planning.index'));
    }
}
