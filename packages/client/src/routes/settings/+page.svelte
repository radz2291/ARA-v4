<script lang="ts">
  import Sidebar from '../../components/Layout/Sidebar.svelte';
</script>

<div class="flex h-screen">
  <Sidebar />
  <div class="flex-1 flex flex-col">
    <header class="h-14 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">Settings</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      <div class="max-w-2xl mx-auto space-y-6">
        <div class="bg-white dark:bg-gray-800 rounded-lg border p-6">
          <h3 class="font-medium mb-4">About</h3>
          <div class="space-y-2 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-500">Version</span>
              <span>0.1.0</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500">SDK</span>
              <span>@mariozechner/pi-coding-agent</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
